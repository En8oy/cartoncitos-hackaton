-- RLS y permisos.

alter table public.tiendas enable row level security;
alter table public.niveles enable row level security;
alter table public.clientes enable row level security;
alter table public.periodos enable row level security;
alter table public.movimientos enable row level security;
alter table public.cobros enable row level security;
alter table public.eventos_pey enable row level security;

---------------------------------------------------------------- tiendas
create policy tiendas_select on public.tiendas
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy tiendas_insert on public.tiendas
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy tiendas_update on public.tiendas
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

---------------------------------------------------------------- niveles
create policy niveles_todo on public.niveles
  for all to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())))
  with check (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())));

---------------------------------------------------------------- clientes
create policy clientes_select on public.clientes
  for select to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())));

create policy clientes_insert on public.clientes
  for insert to authenticated
  with check (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())));

create policy clientes_update on public.clientes
  for update to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())))
  with check (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())));

-- Solo se borra un cliente con saldo 0; si no, se archiva (activo = false).
create policy clientes_delete on public.clientes
  for delete to authenticated
  using (
    tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid()))
    and coalesce((
      select sum(case m.tipo when 'fiado' then m.monto_centavos else -m.monto_centavos end)
      from public.movimientos m where m.cliente_id = clientes.id
    ), 0) = 0
  );

---------------------------------------------------------------- periodos (solo lectura)
create policy periodos_select on public.periodos
  for select to authenticated
  using (cliente_id in (
    select c.id from public.clientes c
    where c.tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid()))));

---------------------------------------------------------------- movimientos
create policy movimientos_select on public.movimientos
  for select to authenticated
  using (cliente_id in (
    select c.id from public.clientes c
    where c.tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid()))));

-- El tendero solo inserta fiados y ajustes (los abonos los escribe registrar_pago).
create policy movimientos_insert on public.movimientos
  for insert to authenticated
  with check (
    tipo in ('fiado', 'ajuste')
    and cobro_id is null
    and cliente_id in (
      select c.id from public.clientes c
      where c.tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid()))));

-- Solo fiados de menos de 10 minutos.
create policy movimientos_delete on public.movimientos
  for delete to authenticated
  using (
    tipo = 'fiado'
    and created_at > now() - interval '10 minutes'
    and cliente_id in (
      select c.id from public.clientes c
      where c.tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid()))));

---------------------------------------------------------------- cobros (solo lectura)
create policy cobros_select on public.cobros
  for select to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())));

---------------------------------------------------------------- eventos_pey: sin políticas (solo service role)
revoke all on public.eventos_pey from anon, authenticated;

---------------------------------------------------------------- vista
revoke all on public.saldos_clientes from anon;
grant select on public.saldos_clientes to authenticated, service_role;

---------------------------------------------------------------- funciones
-- Internas: ni anon ni authenticated. service_role (Edge Functions) sí.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.hoy_mx()',
    'public.periodo_intervalo(text)',
    'public.siguiente_fecha(date, text)',
    'public.nuevo_token()',
    'public.saldo_cliente(uuid)',
    'public.sembrar_niveles(uuid)',
    'public.recalcular_periodos(uuid)',
    'public.procesar_dia_de_pago(uuid)',
    'public.recordatorios_diarios()',
    'public.registrar_pago(text, int, jsonb)',
    'public.cartoncito_publico(text)',
    'public.guardar_frecuencia(text, text)',
    'public.demo_password()',
    'public.configurar_demo(text)',
    'public.demo_mov(uuid, text, int, numeric, text, boolean)',
    'public.demo_periodo(uuid, int, int, int, int)',
    'public.demo_cliente(uuid, int, text, text, text)',
    'public.reset_demo_interno()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;

  -- Funciones de trigger: nadie las llama directo.
  foreach f in array array[
    'public.tg_tiendas_proteger()',
    'public.tg_tiendas_sembrar_niveles()',
    'public.tg_clientes_proteger()',
    'public.tg_clientes_antes()',
    'public.tg_clientes_primer_periodo()',
    'public.tg_movimientos_limite()',
    'public.tg_movimientos_recalcular()',
    'public.tg_movimientos_borrar()',
    'public.tg_movimientos_inmutables()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  -- RPC del front: solo con sesión.
  foreach f in array array[
    'public.regenerar_token(uuid)',
    'public.simular_dia_de_pago()',
    'public.reset_demo()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$$;
