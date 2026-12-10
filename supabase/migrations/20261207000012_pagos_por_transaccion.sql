-- Pey: un QR de CoDi puede pagarse más de una vez mientras no expire, y cada
-- pago llega con su propio transactionId. El abono se registra por transacción
-- (idempotente por transactionId), no uno por cobro.

alter table public.movimientos drop constraint if exists movimientos_cobro_id_key;
alter table public.movimientos add column pey_transaccion_id text unique;

-- Antes: registrar_pago(text, int, jsonb). Ahora acepta la transacción.
drop function if exists public.registrar_pago(text, int, jsonb);

create function public.registrar_pago(
  p_pey_id text, p_monto_pagado int, p_payload jsonb, p_transaccion text default null)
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

  -- El id de Banxico puede llegar en otra capitalización.
  select * into v_cobro from public.cobros where lower(pey_id) = lower(p_pey_id) for update;
  if not found then
    return jsonb_build_object('estado', 'desconocido', 'cliente_id', null, 'token_publico', null);
  end if;

  select token_publico into v_token from public.clientes where id = v_cobro.cliente_id;

  -- Repetido: misma transacción ya registrada; sin transacción (modo simulado), cualquier abono del cobro.
  if (p_transaccion is not null and exists (select 1 from public.movimientos where pey_transaccion_id = p_transaccion))
     or (p_transaccion is null and exists (select 1 from public.movimientos where cobro_id = v_cobro.id)) then
    update public.eventos_pey set procesado = true where id = v_evento;
    return jsonb_build_object('estado', 'repetido', 'cliente_id', v_cobro.cliente_id,
                              'token_publico', v_token, 'cobro_id', v_cobro.id);
  end if;

  v_monto := coalesce(p_monto_pagado, v_cobro.monto_centavos);
  if v_monto <= 0 then
    raise exception using errcode = '22023', message = 'Monto pagado inválido.';
  end if;

  -- El trigger after insert llama a recalcular_periodos.
  insert into public.movimientos (cliente_id, tipo, monto_centavos, nota, nota_visible, cobro_id, pey_transaccion_id)
  values (v_cobro.cliente_id, 'abono', v_monto, 'Abono con CoDi', true, v_cobro.id, p_transaccion)
  on conflict (pey_transaccion_id) do nothing
  returning id into v_mov;

  if v_mov is not null then
    update public.cobros
       set estado = 'pagado',
           monto_pagado_centavos = coalesce(monto_pagado_centavos, 0) + v_monto,
           pagado_at = coalesce(pagado_at, now())
     where id = v_cobro.id;
  end if;

  update public.eventos_pey set procesado = true where id = v_evento;

  return jsonb_build_object(
    'estado', case when v_mov is null then 'repetido' else 'aplicado' end,
    'cliente_id', v_cobro.cliente_id, 'token_publico', v_token, 'cobro_id', v_cobro.id);
end
$$;

revoke all on function public.registrar_pago(text, int, jsonb, text) from public, anon, authenticated;
grant execute on function public.registrar_pago(text, int, jsonb, text) to service_role;
