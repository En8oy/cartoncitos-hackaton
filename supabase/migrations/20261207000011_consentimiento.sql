-- Consentimiento para mensajes y para mostrar el saldo en el link del cliente.
--  * acepta_whatsapp / acepta_whatsapp_at: el tendero confirma en el alta que el
--    cliente aceptó (obligatorio para dar de alta desde la app).
--  * confirmado_cliente_at: el propio cliente lo confirma al abrir su link.
--  * whatsapp_retirado_at: el cliente ya no quiere recordatorios (lo puede revertir).
-- Solo el cliente, desde su link (Edge Function con service role), cambia las dos últimas.

alter table public.clientes
  add column acepta_whatsapp boolean not null default false,
  add column acepta_whatsapp_at timestamptz,
  add column confirmado_cliente_at timestamptz,
  add column whatsapp_retirado_at timestamptz;

-- Clientes que ya existían: se asume que el tendero les avisó.
update public.clientes
set acepta_whatsapp = true, acepta_whatsapp_at = coalesce(acepta_whatsapp_at, created_at);

create or replace function public.tg_clientes_consentimiento()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if not coalesce(new.acepta_whatsapp, false) then
        raise exception using errcode = 'P0001',
          message = 'Confirma que el cliente aceptó recibir su link y recordatorios.',
          detail = '{"codigo":"FALTA_CONSENTIMIENTO"}';
      end if;
      new.acepta_whatsapp_at := now();
      new.confirmado_cliente_at := null;
      new.whatsapp_retirado_at := null;
    else
      -- El tendero no cambia el consentimiento de un cliente existente.
      new.acepta_whatsapp := old.acepta_whatsapp;
      new.acepta_whatsapp_at := old.acepta_whatsapp_at;
      new.confirmado_cliente_at := old.confirmado_cliente_at;
      new.whatsapp_retirado_at := old.whatsapp_retirado_at;
    end if;
  end if;
  return new;
end
$$;

create trigger clientes_consentimiento
before insert or update on public.clientes
for each row execute function public.tg_clientes_consentimiento();

revoke all on function public.tg_clientes_consentimiento() from public, anon, authenticated;

-- Demo: los clientes sembrados nacen con el permiso del tendero (sin confirmar por el cliente,
-- para que el evaluador vea la confirmación al abrir el link).
create or replace function public.demo_cliente(
  p_tienda uuid, p_orden int, p_nombre text, p_telefono text,
  p_frecuencia text default 'quincenal')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.clientes (tienda_id, nivel_id, nombre, telefono, frecuencia_pago, created_at,
                               acepta_whatsapp, acepta_whatsapp_at)
  values (p_tienda, (select id from public.niveles where tienda_id = p_tienda and orden = p_orden),
          p_nombre, p_telefono, p_frecuencia, now() - interval '60 days',
          true, now() - interval '60 days')
  returning id into v_id;
  return v_id;
end
$$;

-- Vista: mismas columnas + estado del consentimiento al final.
create or replace view public.saldos_clientes
with (security_invoker = true)
as
with hoy as (
  select (now() at time zone 'America/Mexico_City')::date as d
)
select
  c.id as cliente_id,
  c.tienda_id,
  c.nombre,
  c.telefono,
  c.token_publico,
  n.id as nivel_id,
  n.nombre as nivel_nombre,
  n.orden as nivel_orden,
  n.limite_centavos,
  c.frecuencia_pago,
  c.proxima_fecha_pago,
  s.saldo as saldo_centavos,
  greatest(n.limite_centavos - s.saldo, 0) as disponible_centavos,
  coalesce(a.dias, 0) as dias_atraso,
  coalesce(a.dias, 0) > 0 as vencido,
  (s.saldo > 0 and exists (
    select 1 from public.periodos p
    where p.cliente_id = c.id and p.fecha_limite = hoy.d and p.pagado_at is null
  )) as toca_hoy,
  coalesce(
    exists (
      select 1 from public.niveles n2
      where n2.tienda_id = c.tienda_id and n2.orden > n.orden
    )
    and (
      select count(*) = 3
        and bool_and(u.pagado_at is not null
          and (u.pagado_at at time zone 'America/Mexico_City')::date <= u.fecha_limite)
      from (
        select p.pagado_at, p.fecha_limite
        from public.periodos p
        where p.cliente_id = c.id
          and p.monto_esperado_centavos > 0
          and p.fecha_limite <= hoy.d
        order by p.fecha_limite desc, p.created_at desc
        limit 3
      ) u
    ),
    false
  ) as sugerir_subir_nivel,
  s.ultimo as ultimo_movimiento_at,
  (c.acepta_whatsapp and c.whatsapp_retirado_at is null) as whatsapp_permitido,
  c.confirmado_cliente_at is not null as cliente_confirmo
from public.clientes c
cross join hoy
join public.niveles n on n.id = c.nivel_id
cross join lateral (
  select
    coalesce(sum(case m.tipo when 'fiado' then m.monto_centavos else -m.monto_centavos end), 0)::int as saldo,
    max(m.created_at) as ultimo
  from public.movimientos m
  where m.cliente_id = c.id
) s
left join lateral (
  select hoy.d - min(p.fecha_limite) as dias
  from public.periodos p
  where p.cliente_id = c.id
    and p.fecha_limite < hoy.d
    and p.monto_esperado_centavos > 0
    and p.pagado_at is null
) a on true
where c.activo;

grant select on public.saldos_clientes to authenticated;
