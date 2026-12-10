-- Pagos, página pública, frecuencia y token.

-- Registra un pago confirmado por Pey. Una transacción, idempotente.
create or replace function public.registrar_pago(p_pey_id text, p_monto_pagado int, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evento uuid;
  v_cobro public.cobros%rowtype;
  v_token text;
  v_monto int;
  v_mov uuid;
begin
  insert into public.eventos_pey (pey_id, tipo, payload)
  values (p_pey_id, coalesce(p_payload ->> 'tipo', 'pago'), coalesce(p_payload, '{}'::jsonb))
  returning id into v_evento;

  select * into v_cobro from public.cobros where pey_id = p_pey_id for update;
  if not found then
    return jsonb_build_object('estado', 'desconocido', 'cliente_id', null, 'token_publico', null);
  end if;

  select token_publico into v_token from public.clientes where id = v_cobro.cliente_id;

  if exists (select 1 from public.movimientos where cobro_id = v_cobro.id) then
    update public.eventos_pey set procesado = true where id = v_evento;
    return jsonb_build_object('estado', 'repetido', 'cliente_id', v_cobro.cliente_id,
                              'token_publico', v_token, 'cobro_id', v_cobro.id);
  end if;

  v_monto := coalesce(p_monto_pagado, v_cobro.monto_centavos);
  if v_monto <= 0 then
    raise exception using errcode = '22023', message = 'Monto pagado inválido.';
  end if;

  update public.cobros
     set estado = 'pagado', monto_pagado_centavos = v_monto, pagado_at = now()
   where id = v_cobro.id;

  -- El trigger after insert llama a recalcular_periodos.
  insert into public.movimientos (cliente_id, tipo, monto_centavos, nota, nota_visible, cobro_id)
  values (v_cobro.cliente_id, 'abono', v_monto, 'Abono con CoDi', true, v_cobro.id)
  on conflict (cobro_id) do nothing
  returning id into v_mov;

  update public.eventos_pey set procesado = true where id = v_evento;

  return jsonb_build_object(
    'estado', case when v_mov is null then 'repetido' else 'aplicado' end,
    'cliente_id', v_cobro.cliente_id, 'token_publico', v_token, 'cobro_id', v_cobro.id);
end
$$;

-- Datos de la página pública. null si el token no existe o el cliente está archivado.
create or replace function public.cartoncito_publico(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_c public.clientes%rowtype;
  v_s public.saldos_clientes%rowtype;
begin
  select * into v_c from public.clientes where token_publico = p_token and activo;
  if not found then
    return null;
  end if;
  select * into v_s from public.saldos_clientes where cliente_id = v_c.id;

  return jsonb_build_object(
    'tienda', (select jsonb_build_object('nombre', t.nombre, 'telefono', t.telefono)
                 from public.tiendas t where t.id = v_c.tienda_id),
    'cliente', jsonb_build_object(
      'nombre', v_c.nombre,
      'nivel', v_s.nivel_nombre,
      'frecuencia_pago', v_c.frecuencia_pago,
      'proxima_fecha_pago', v_c.proxima_fecha_pago,
      'dias_atraso', v_s.dias_atraso),
    'saldo_centavos', v_s.saldo_centavos,
    'limite_centavos', v_s.limite_centavos,
    'cobro_en_curso', (
      select jsonb_build_object('id', b.id, 'origen', b.origen,
                                'monto_centavos', b.monto_centavos, 'created_at', b.created_at)
      from public.cobros b
      where b.cliente_id = v_c.id and b.estado = 'pendiente'
        and (b.expira_at is null or b.expira_at > now())
      order by b.created_at desc limit 1),
    'movimientos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'tipo', m.tipo, 'monto_centavos', m.monto_centavos,
               'nota', case when m.nota_visible then m.nota end,
               'created_at', m.created_at) order by m.created_at desc)
      from (select * from public.movimientos
             where cliente_id = v_c.id
             order by created_at desc limit 50) m
    ), '[]'::jsonb)
  );
end
$$;

-- Frecuencia elegida por el cliente. null si el token no sirve.
create or replace function public.guardar_frecuencia(p_token text, p_frecuencia text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_hoy date := public.hoy_mx();
  v_fecha date;
  v_periodo uuid;
  v_saldo int;
begin
  if p_frecuencia is null or p_frecuencia not in ('semanal', 'quincenal', 'mensual') then
    raise exception using errcode = '22023', message = 'Frecuencia no válida.';
  end if;

  select id into v_id from public.clientes
   where token_publico = p_token and activo
   for update;
  if v_id is null then
    return null;
  end if;

  v_fecha := public.siguiente_fecha(v_hoy, p_frecuencia);
  update public.clientes
     set frecuencia_pago = p_frecuencia, proxima_fecha_pago = v_fecha
   where id = v_id;

  select id into v_periodo from public.periodos
   where cliente_id = v_id and fecha_limite >= v_hoy
   order by fecha_limite desc, created_at desc limit 1;

  if v_periodo is not null then
    update public.periodos set fecha_limite = v_fecha where id = v_periodo;
  else
    v_saldo := public.saldo_cliente(v_id);
    insert into public.periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos, pagado_at)
    values (v_id, v_hoy, v_fecha, greatest(v_saldo, 0), case when v_saldo <= 0 then now() end);
  end if;

  return jsonb_build_object('frecuencia_pago', p_frecuencia, 'proxima_fecha_pago', v_fecha);
end
$$;

-- RPC: nuevo token público; el anterior deja de servir.
create or replace function public.regenerar_token(p_cliente_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  update public.clientes
     set token_publico = public.nuevo_token()
   where id = p_cliente_id
     and tienda_id in (select id from public.tiendas where user_id = auth.uid())
  returning token_publico into v_token;

  if v_token is null then
    raise exception using errcode = 'P0002', message = 'No encontrado';
  end if;
  return v_token;
end
$$;
