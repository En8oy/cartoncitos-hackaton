-- Cobro automático: el día que le toca pagar (y cada 3 días de atraso), además del SMS,
-- Cartoncitos le manda al cliente un Mensaje de Cobro CoDi a su celular (Pey POST /codi/pn)
-- por lo que debía pagar a hoy. Solo a clientes con consentimiento y si la tienda lo activa.

alter table public.tiendas
  add column cobro_automatico boolean not null default true;

alter table public.recordatorios
  add column cobro_id uuid references public.cobros(id) on delete set null,
  add column monto_cobro_centavos int check (monto_cobro_centavos is null or monto_cobro_centavos > 0);

-- Lo que el cliente debía pagar a hoy: de sus periodos vencidos sin pagar, lo esperado
-- menos lo abonado desde que empezó ese periodo. Cada periodo ya arrastra el saldo del
-- anterior, por eso se toma el mayor y no la suma. Siempre entre 0 y el saldo.
create or replace function public.monto_vencido(p_cliente_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, least(
    public.saldo_cliente(p_cliente_id),
    coalesce((
      select max(p.monto_esperado_centavos - coalesce((
        select sum(m.monto_centavos)
        from public.movimientos m
        where m.cliente_id = p.cliente_id
          and m.tipo in ('abono', 'ajuste')
          and (m.created_at at time zone 'America/Mexico_City')::date >= p.inicio
      ), 0))
      from public.periodos p
      where p.cliente_id = p_cliente_id
        and p.pagado_at is null
        and p.monto_esperado_centavos > 0
        and p.fecha_limite <= public.hoy_mx()
    ), 0)
  ))::int;
$$;
revoke all on function public.monto_vencido(uuid) from public, anon, authenticated;
grant execute on function public.monto_vencido(uuid) to service_role;

-- Igual que en la migración 14, más monto_cobro_centavos (solo 'dia' y 'atraso') y
-- cobro_automatico de la tienda.
drop function public.candidatos_recordatorio(uuid);
create function public.candidatos_recordatorio(p_tienda uuid default null)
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
  select b.tienda_id, b.tienda_nombre, b.es_demo, b.cobro_automatico,
         b.cliente_id, b.nombre, b.telefono, b.token_publico, b.saldo_centavos,
         case when b.tipo in ('dia', 'atraso') then nullif(public.monto_vencido(b.cliente_id), 0) end,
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
