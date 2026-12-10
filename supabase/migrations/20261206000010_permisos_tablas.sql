-- Permisos explícitos sobre tablas. Los proyectos nuevos de Supabase ya no
-- otorgan privilegios por omisión a anon/authenticated/service_role en public.
-- RLS sigue filtrando las filas; esto solo habilita las operaciones.

grant usage on schema public to anon, authenticated, service_role;

-- Edge Functions y scripts con llave de servicio: todo.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Tendero (con sesión): solo lo que permite el contrato.
grant select, insert, update          on public.tiendas     to authenticated;
grant select, insert, update, delete  on public.niveles     to authenticated;
grant select, insert, update, delete  on public.clientes    to authenticated;
grant select, insert, delete          on public.movimientos to authenticated;
grant select                          on public.periodos    to authenticated;
grant select                          on public.cobros      to authenticated;
grant select                          on public.saldos_clientes to authenticated;

-- anon no toca tablas: la página pública usa Edge Functions.
revoke all on all tables in schema public from anon;
