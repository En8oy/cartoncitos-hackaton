begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, instance_id, aud, role, email) values
  ('dddddddd-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'g1@test.mx'),
  ('dddddddd-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'g2@test.mx'),
  ('dddddddd-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'g3@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('dddddddd-0000-0000-0000-0000000000a1', 'dddddddd-0000-0000-0000-000000000001', 'Tienda G1'),
  ('dddddddd-0000-0000-0000-0000000000a2', 'dddddddd-0000-0000-0000-000000000002', 'Tienda G2');

-- Lo que deja el job: solo ids.
insert into tiendas_google (place_id, region) values
  ('ChIJ_parras_000001', 'parras'),
  ('ChIJ_parras_000002', 'parras'),
  ('ChIJ_cdmx_0000001', 'cdmx');

---------------------------------------------------------------- anon
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select count(*) from tiendas_google $$, '42501', null, 'anon no lee la tabla directo');
select throws_ok($$ select reclamar_google('ChIJ_parras_000001', 'parras') $$, '42501', null, 'anon no puede reclamar');
select is((mapa_resumen()->'google')::jsonb,
  '[{"region":"parras","total":2,"reclamadas":0},{"region":"cdmx","total":1,"reclamadas":0}]'::jsonb,
  'resumen de Google por región');
select is((select count(*)::int from google_reclamadas(array['ChIJ_parras_000001'])), 0, 'nadie la ha reclamado');

---------------------------------------------------------------- G1 reclama
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select reclamar_google('ChIJ_parras_000001', 'parras') $$, 'G1 reclama su negocio');
select lives_ok($$ select reclamar_google('ChIJ_parras_000001', 'parras') $$, 'reclamar dos veces el mismo no falla');
select is(array(select google_reclamadas(array['ChIJ_parras_000001', 'ChIJ_parras_000002'])),
  array['ChIJ_parras_000001'], 'google_reclamadas regresa solo la reclamada');
select throws_ok($$ select reclamar_google('corto', 'parras') $$, '22023', null, 'place_id inválido');

-- Corrige: reclama otro (nuevo, no lo había encontrado el job) y suelta el primero.
select lives_ok($$ select reclamar_google('ChIJ_nuevo_00000001', 'marte') $$, 'reclama uno que el job no conocía');
select is(array(select google_reclamadas(array['ChIJ_parras_000001', 'ChIJ_nuevo_00000001'])),
  array['ChIJ_nuevo_00000001'], 'al reclamar otro, suelta el anterior');

---------------------------------------------------------------- G2 choca
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select reclamar_google('ChIJ_nuevo_00000001', 'parras') $$, 'P0001',
  'Esta tienda ya fue reclamada en Cartoncitos.', 'otra tienda no puede reclamar el mismo negocio');

---------------------------------------------------------------- sin tienda
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select reclamar_google('ChIJ_parras_000002', 'parras') $$, 'P0001',
  'Primero registra tu tienda.', 'sin tienda no se reclama');

reset role;
select is((select region from tiendas_google where place_id = 'ChIJ_nuevo_00000001'), 'otra',
  'una región desconocida se guarda como otra');
select ok(not exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'tiendas_google'
    and column_name not in ('place_id', 'region', 'tienda_id', 'encontrada_at', 'vista_at', 'reclamada_at')
), 'la tabla solo guarda ids y fechas, nada del contenido de Google');

select * from finish();
rollback;
