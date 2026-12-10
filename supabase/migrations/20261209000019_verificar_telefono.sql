-- Verificación del teléfono del cliente por SMS.
-- Al darlo de alta le llega un SMS de bienvenida con un código de 6 dígitos; el cliente se
-- lo dicta al tendero y su número queda confirmado (clientes.telefono_verificado_at).
-- Sirve de prueba de que el número es suyo: ahí le llegan recordatorios y cobros CoDi.
-- El cobro automático (migración 18) solo sale a teléfonos verificados.

alter table public.clientes add column telefono_verificado_at timestamptz;

-- El tendero no puede marcar el teléfono como verificado; si cambia el número, se pierde.
create or replace function public.tg_clientes_verificacion()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.telefono_verificado_at := null;
    else
      new.telefono_verificado_at := old.telefono_verificado_at;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.telefono is distinct from old.telefono then
    new.telefono_verificado_at := null;
  end if;
  return new;
end
$$;
revoke all on function public.tg_clientes_verificacion() from public, anon, authenticated;

create trigger clientes_verificacion
before insert or update on public.clientes
for each row execute function public.tg_clientes_verificacion();

-- Códigos enviados. Solo service_role (Edge Function verificar-telefono).
create table public.verificaciones_telefono (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  telefono text not null,
  codigo_hash text not null,
  intentos int not null default 0,
  expira_at timestamptz not null,
  usado_at timestamptz,
  proveedor_id text,
  created_at timestamptz not null default now()
);
create index verificaciones_telefono_cliente_idx on public.verificaciones_telefono (cliente_id, created_at desc);

alter table public.verificaciones_telefono enable row level security;
revoke all on public.verificaciones_telefono from public, anon, authenticated;
grant all on public.verificaciones_telefono to service_role;

-- Igual que en la migración 18, pero el cobro automático exige teléfono verificado.
create or replace function public.candidatos_recordatorio(p_tienda uuid default null)
returns table (
  tienda_id uuid, tienda_nombre text, es_demo boolean, cobro_automatico boolean,
  cliente_id uuid, nombre text, telefono text, token_publico text, saldo_centavos int,
  monto_cobro_centavos int, tipo text, dias_atraso int, fecha date
)
language sql
stable
security definer
set search_path = public
as $$
  with hoy as (select (now() at time zone 'America/Mexico_City')::date as d),
  base as (
    select s.*, t.nombre as tienda_nombre, t.es_demo, t.cobro_automatico, hoy.d,
      (cl.telefono_verificado_at is not null) as verificado,
      case
        when s.toca_hoy then 'dia'
        when s.vencido and s.dias_atraso between 3 and 15 and s.dias_atraso % 3 = 0 then 'atraso'
        when s.proxima_fecha_pago = hoy.d + 1 then 'previo'
      end as tipo
    from public.saldos_clientes s
    join public.tiendas t on t.id = s.tienda_id
    join public.clientes cl on cl.id = s.cliente_id
    cross join hoy
    where s.saldo_centavos > 0
      and s.whatsapp_permitido
      and (p_tienda is null or s.tienda_id = p_tienda)
  )
  select b.tienda_id, b.tienda_nombre, b.es_demo, b.cobro_automatico,
         b.cliente_id, b.nombre, b.telefono, b.token_publico, b.saldo_centavos,
         case when b.tipo in ('dia', 'atraso') and b.verificado
              then nullif(public.monto_vencido(b.cliente_id), 0) end,
         b.tipo, b.dias_atraso, b.d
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
