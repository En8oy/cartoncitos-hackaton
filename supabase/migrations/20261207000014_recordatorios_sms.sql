-- Recordatorios automáticos por SMS (httpSMS: el SMS sale de un Android con SIM).
-- Bitácora por envío, candidatos del día y disparo diario a las 10:00 CDMX vía pg_net.

create extension if not exists pg_net with schema extensions;

create table public.recordatorios (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  canal text not null default 'sms' check (canal in ('sms')),
  tipo text not null check (tipo in ('previo', 'dia', 'atraso')),
  fecha date not null,
  telefono text not null,
  saldo_centavos int not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'enviado', 'entregado', 'fallido')),
  proveedor_id text unique,
  error text,
  created_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  -- Un recordatorio de cada tipo por cliente y día.
  unique (cliente_id, tipo, fecha)
);
create index recordatorios_tienda_idx on public.recordatorios (tienda_id, created_at desc);

alter table public.recordatorios enable row level security;
create policy "tendero ve sus recordatorios" on public.recordatorios
  for select to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = auth.uid()));
grant select on public.recordatorios to authenticated;
grant all on public.recordatorios to service_role;

-- Candidatos de hoy (zona CDMX), con consentimiento vigente y saldo:
--   previo  -> su fecha de pago es mañana
--   dia     -> hoy le toca pagar
--   atraso  -> vencido, cada 3 días (3, 6, 9 … hasta 15)
-- p_tienda null = todas las tiendas. Excluye los que ya tienen ese tipo registrado hoy.
create or replace function public.candidatos_recordatorio(p_tienda uuid default null)
returns table (
  tienda_id uuid, tienda_nombre text, es_demo boolean, cliente_id uuid, nombre text, telefono text,
  token_publico text, saldo_centavos int, tipo text, dias_atraso int, fecha date
)
language sql
stable
security definer
set search_path = public
as $$
  with hoy as (select (now() at time zone 'America/Mexico_City')::date as d),
  base as (
    select s.*, t.nombre as tienda_nombre, t.es_demo, hoy.d,
      case
        when s.toca_hoy then 'dia'
        when s.vencido and s.dias_atraso between 3 and 15 and s.dias_atraso % 3 = 0 then 'atraso'
        when s.proxima_fecha_pago = hoy.d + 1 then 'previo'
      end as tipo
    from public.saldos_clientes s
    join public.tiendas t on t.id = s.tienda_id
    cross join hoy
    where s.saldo_centavos > 0
      and s.whatsapp_permitido
      and (p_tienda is null or s.tienda_id = p_tienda)
  )
  select b.tienda_id, b.tienda_nombre, b.es_demo, b.cliente_id, b.nombre, b.telefono, b.token_publico,
         b.saldo_centavos, b.tipo, b.dias_atraso, b.d
  from base b
  where b.tipo is not null
    and not exists (
      select 1 from public.recordatorios r
      where r.cliente_id = b.cliente_id and r.tipo = b.tipo and r.fecha = b.d
    )
  order by b.tienda_id, b.nombre;
$$;
revoke all on function public.candidatos_recordatorio(uuid) from public, anon, authenticated;
grant execute on function public.candidatos_recordatorio(uuid) to service_role;

-- Baja por SMS ("BAJA"): retira el consentimiento de todos los clientes con ese teléfono.
create or replace function public.baja_recordatorios_por_telefono(p_telefono text)
returns int
language sql
security definer
set search_path = public
as $$
  with u as (
    update public.clientes set whatsapp_retirado_at = now()
    where telefono = p_telefono and whatsapp_retirado_at is null
    returning 1
  )
  select count(*)::int from u;
$$;
revoke all on function public.baja_recordatorios_por_telefono(text) from public, anon, authenticated;
grant execute on function public.baja_recordatorios_por_telefono(text) to service_role;

-- Disparo diario: llama a la Edge Function enviar-recordatorios con un secreto compartido.
-- La URL y el secreto viven en Vault ('funciones_url', 'recordatorios_secreto'); sin ellos no hace nada.
create or replace function public.disparar_recordatorios()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secreto text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'funciones_url' limit 1;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'recordatorios_secreto' limit 1;
  if v_url is null or v_secreto is null then
    return null;
  end if;
  return net.http_post(
    url := v_url || '/enviar-recordatorios',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-recordatorios-secreto', v_secreto),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end
$$;
revoke all on function public.disparar_recordatorios() from public, anon, authenticated;
grant execute on function public.disparar_recordatorios() to service_role;

-- Configura (o cambia) la URL de funciones y el secreto en Vault. Solo service_role.
create or replace function public.configurar_recordatorios(p_url text, p_secreto text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'funciones_url';
  if v_id is null then
    perform vault.create_secret(p_url, 'funciones_url', 'URL base de las Edge Functions');
  else
    perform vault.update_secret(v_id, p_url);
  end if;
  select id into v_id from vault.secrets where name = 'recordatorios_secreto';
  if v_id is null then
    perform vault.create_secret(p_secreto, 'recordatorios_secreto', 'Secreto del disparo de recordatorios');
  else
    perform vault.update_secret(v_id, p_secreto);
  end if;
end
$$;
revoke all on function public.configurar_recordatorios(text, text) from public, anon, authenticated;
grant execute on function public.configurar_recordatorios(text, text) to service_role;

-- 16:00 UTC = 10:00 en la Ciudad de México.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'enviar-recordatorios') then
    perform cron.unschedule('enviar-recordatorios');
  end if;
  perform cron.schedule('enviar-recordatorios', '0 16 * * *', 'select public.disparar_recordatorios()');
end
$$;
