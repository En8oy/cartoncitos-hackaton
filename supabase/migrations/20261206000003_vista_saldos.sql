-- Vista saldos_clientes (security_invoker: respeta RLS de quien consulta).
-- "Hoy" se calcula en línea (equivale a hoy_mx()) para no exponer funciones internas.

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
  s.ultimo as ultimo_movimiento_at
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
