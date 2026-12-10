-- Periodos de pago, recordatorios diarios y "simular día de pago".

-- Marca como pagados los periodos cubiertos. Si el saldo queda <= 0, todos.
create or replace function public.recalcular_periodos(p_cliente_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saldo int := public.saldo_cliente(p_cliente_id);
begin
  if v_saldo <= 0 then
    update public.periodos
       set pagado_at = now()
     where cliente_id = p_cliente_id and pagado_at is null;
    return;
  end if;

  update public.periodos p
     set pagado_at = now()
   where p.cliente_id = p_cliente_id
     and p.pagado_at is null
     and p.monto_esperado_centavos > 0
     and (
       select coalesce(sum(m.monto_centavos), 0)
       from public.movimientos m
       where m.cliente_id = p_cliente_id
         and m.tipo in ('abono', 'ajuste')
         and (m.created_at at time zone 'America/Mexico_City')::date >= p.inicio
     ) >= p.monto_esperado_centavos;
end
$$;

-- Cierra los periodos que vencen hoy (o antes, si el cron se saltó un día),
-- abre el siguiente y recorre proxima_fecha_pago. p_tienda_id null = todas.
create or replace function public.procesar_dia_de_pago(p_tienda_id uuid default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hoy date := public.hoy_mx();
  v_saldo int;
  v_nueva date;
  v_n int := 0;
  r record;
begin
  for r in
    select c.id, c.frecuencia_pago, ult.id as periodo_id
    from public.clientes c
    join lateral (
      select p.id, p.fecha_limite
      from public.periodos p
      where p.cliente_id = c.id
      order by p.fecha_limite desc, p.created_at desc
      limit 1
    ) ult on true
    where c.activo
      and (p_tienda_id is null or c.tienda_id = p_tienda_id)
      and ult.fecha_limite <= v_hoy
  loop
    v_saldo := public.saldo_cliente(r.id);

    -- Sin saldo, el periodo que cierra queda cubierto.
    if v_saldo <= 0 then
      update public.periodos set pagado_at = now()
       where id = r.periodo_id and pagado_at is null;
    end if;

    v_nueva := public.siguiente_fecha(v_hoy, r.frecuencia_pago);

    insert into public.periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos, pagado_at)
    values (r.id, v_hoy, v_nueva, greatest(v_saldo, 0),
            case when v_saldo <= 0 then now() end);

    update public.clientes set proxima_fecha_pago = v_nueva where id = r.id;
    v_n := v_n + 1;
  end loop;

  return v_n;
end
$$;

-- pg_cron diario (00:05 CDMX). No envía nada: "Cobrar hoy" es la vista.
create or replace function public.recordatorios_diarios()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cerrados int := public.procesar_dia_de_pago(null);
begin
  return jsonb_build_object(
    'cerrados', v_cerrados,
    'vencidos', (select count(*) from public.saldos_clientes where vencido),
    'cobrar_hoy', (select count(*) from public.saldos_clientes where toca_hoy)
  );
end
$$;

-- RPC del botón "simular día de pago" (tienda del usuario).
create or replace function public.simular_dia_de_pago()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tienda uuid;
  v_hoy date := public.hoy_mx();
  v_cerrados int;
  r record;
begin
  select id into v_tienda from public.tiendas where user_id = auth.uid();
  if v_tienda is null then
    raise exception using errcode = 'P0002', message = 'No encontrado';
  end if;

  for r in
    select c.id,
           (select p.id from public.periodos p
             where p.cliente_id = c.id and p.fecha_limite >= v_hoy
             order by p.fecha_limite desc, p.created_at desc limit 1) as periodo_id
    from public.clientes c
    where c.tienda_id = v_tienda
      and c.activo
      and public.saldo_cliente(c.id) > 0
  loop
    if r.periodo_id is not null then
      update public.periodos
         set fecha_limite = v_hoy, pagado_at = null
       where id = r.periodo_id;
    else
      insert into public.periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos)
      values (r.id, v_hoy, v_hoy, greatest(public.saldo_cliente(r.id), 0));
    end if;
    update public.clientes set proxima_fecha_pago = v_hoy where id = r.id;
  end loop;

  v_cerrados := public.procesar_dia_de_pago(v_tienda);

  return jsonb_build_object(
    'cerrados', v_cerrados,
    'vencidos', (select count(*) from public.saldos_clientes where tienda_id = v_tienda and vencido),
    'cobrar_hoy', coalesce((
      select jsonb_agg(jsonb_build_object(
               'cliente_id', s.cliente_id,
               'nombre', s.nombre,
               'telefono', s.telefono,
               'token_publico', s.token_publico,
               'saldo_centavos', s.saldo_centavos) order by s.nombre)
      from public.saldos_clientes s
      where s.tienda_id = v_tienda and s.toca_hoy
    ), '[]'::jsonb)
  );
end
$$;
