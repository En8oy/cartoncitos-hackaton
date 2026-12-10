-- Recibo por SMS: cuando Pey confirma un pago y se registra el abono, al cliente le llega
-- un SMS con el monto, el folio, su saldo y su próxima fecha de pago. Uno por abono
-- (movimiento_id único). Bitácora con el estado de entrega que reporta httpSMS: sirve de
-- prueba de que el recibo llegó.

create table public.recibos (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  movimiento_id uuid not null unique references public.movimientos(id) on delete cascade,
  telefono text not null,
  monto_centavos int not null check (monto_centavos > 0),
  saldo_centavos int not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'enviado', 'entregado', 'fallido')),
  proveedor_id text unique,
  error text,
  created_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now()
);
create index recibos_cliente_idx on public.recibos (cliente_id, created_at desc);

alter table public.recibos enable row level security;
create policy "tendero ve sus recibos" on public.recibos
  for select to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = auth.uid()));
grant select on public.recibos to authenticated;
grant all on public.recibos to service_role;

-- registrar_pago: igual que en 000013, y además devuelve movimiento_id y monto_centavos
-- del abono aplicado (para mandar el recibo).
create or replace function public.registrar_pago(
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

  select * into v_cobro from public.cobros where lower(pey_id) = lower(p_pey_id) for update;
  if not found then
    return jsonb_build_object('estado', 'desconocido', 'cliente_id', null, 'token_publico', null);
  end if;

  select token_publico into v_token from public.clientes where id = v_cobro.cliente_id;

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

  insert into public.movimientos (cliente_id, tipo, monto_centavos, nota, nota_visible, cobro_id, pey_transaccion_id)
  values (v_cobro.cliente_id, 'abono', v_monto,
          'Abono con CoDi · Folio ' || lpad(v_cobro.folio::text, 6, '0'), true, v_cobro.id, p_transaccion)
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
    'cliente_id', v_cobro.cliente_id, 'token_publico', v_token, 'cobro_id', v_cobro.id,
    'movimiento_id', v_mov, 'monto_centavos', case when v_mov is null then null else v_monto end);
end
$$;

revoke all on function public.registrar_pago(text, int, jsonb, text) from public, anon, authenticated;
grant execute on function public.registrar_pago(text, int, jsonb, text) to service_role;
