begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Conteos previos (por si la base ya trae tiendas): las pruebas comparan contra ellos.
create temp table antes as
select (mapa_resumen()->>'registradas')::int as registradas,
       (mapa_resumen()->>'en_mapa')::int as en_mapa;
grant select on antes to anon, authenticated;

-- Tres tiendas: M (en el mapa), O (no quiere salir en el mapa), D (demo, en el mapa).
insert into auth.users (id, instance_id, aud, role, email) values
  ('cccccccc-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm@test.mx'),
  ('cccccccc-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'o@test.mx'),
  ('cccccccc-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'd@test.mx');
insert into tiendas (id, user_id, nombre, direccion, lat, lng, mostrar_en_mapa, es_demo) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-000000000001', 'Tienda M', 'Calle 1, Parras', 25.44, -102.18, true, false),
  ('cccccccc-0000-0000-0000-0000000000a2', 'cccccccc-0000-0000-0000-000000000002', 'Tienda O', null, null, null, false, false),
  ('cccccccc-0000-0000-0000-0000000000a3', 'cccccccc-0000-0000-0000-000000000003', 'Tienda Demo', 'Demo', 25.45, -102.17, true, true);

-- Directorio: dos en Parras, uno en CDMX, uno en Parras ya vinculado a M.
insert into directorio_tiendas (id, denue_id, nombre, direccion, region, entidad, municipio, telefono, correo, sitio, lat, lng, tienda_id) values
  ('cccccccc-0000-0000-0000-0000000000e1', 'D1', 'Abarrotes Uno', 'Madero 10, Centro, 27980', 'parras', '05', '024', '8421234567', 'uno@x.mx', 'uno.mx', 25.441, -102.181, null),
  ('cccccccc-0000-0000-0000-0000000000e2', 'D2', 'Miscelánea Dos', 'Hidalgo 5, Centro, 27980', 'parras', '05', '024', '8429999999', null, null, 25.442, -102.182, null),
  ('cccccccc-0000-0000-0000-0000000000e3', 'D3', 'Tienda CDMX', 'Reforma 1, Juárez, 06600', 'cdmx', '09', '015', '5555555555', null, null, 19.43, -99.15, null),
  ('cccccccc-0000-0000-0000-0000000000e4', 'D4', 'Ya Vinculada', 'Allende 3, Centro, 27980', 'parras', '05', '024', null, null, null, 25.443, -102.183, 'cccccccc-0000-0000-0000-0000000000a1');

---------------------------------------------------------------- anon
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$ select count(*) from directorio_tiendas $$, '42501', null, 'anon no lee el directorio directo');

create temp table parras as select * from mapa_puntos(25.3, -102.3, 25.6, -102.0);
select is((select count(*)::int from parras where tipo = 'cartoncito'), 1, 'en el mapa sale solo la tienda que aceptó y no es demo');
select ok(exists (select 1 from parras where id = 'cccccccc-0000-0000-0000-0000000000a1' and tipo = 'cartoncito'),
  'la tienda M sale como cartoncito');
select ok(not exists (select 1 from parras where id = 'cccccccc-0000-0000-0000-0000000000a3'), 'la demo no sale');
select ok(not exists (select 1 from parras where id = 'cccccccc-0000-0000-0000-0000000000a2'), 'sin mostrar_en_mapa no sale');
select is((select count(*)::int from parras where tipo = 'directorio'), 2, 'directorio: solo los no vinculados');
select ok(not exists (select 1 from parras where id = 'cccccccc-0000-0000-0000-0000000000e4'), 'la vinculada no sale como directorio');
select ok(not exists (select 1 from parras where id = 'cccccccc-0000-0000-0000-0000000000e3'), 'el rectángulo deja fuera CDMX');
select is((select tipo from parras limit 1), 'cartoncito', 'cartoncito va primero');
select is((select count(*)::int from mapa_puntos(25.3, -102.3, 25.6, -102.0, 1) where tipo = 'directorio'), 1,
  'p_limite topa el directorio');
select ok(not exists (
  select 1 from parras p where p::text ~ '8421234567|8429999999|uno@x\.mx|uno\.mx'
), 'mapa_puntos no expone teléfono, correo ni sitio');
select is(
  (select array_agg(k order by k) from json_object_keys(directorio_ficha('cccccccc-0000-0000-0000-0000000000e1')) k),
  array['direccion', 'id', 'lat', 'lng', 'nombre', 'region', 'vinculada'],
  'directorio_ficha solo trae datos públicos');
select ok(directorio_ficha(gen_random_uuid()) is null, 'directorio_ficha de un id inexistente es null');

select is((mapa_resumen()->>'registradas')::int, (select registradas from antes) + 2, 'registradas cuenta las no demo');
select is((mapa_resumen()->>'en_mapa')::int, (select en_mapa from antes) + 1, 'en_mapa cuenta las no demo visibles');
select is((mapa_resumen()->'directorio')::jsonb,
  '[{"region":"parras","total":3,"vinculadas":1},{"region":"cdmx","total":1,"vinculadas":0}]'::jsonb,
  'resumen del directorio en Parras');
select throws_ok($$ select vincular_directorio('cccccccc-0000-0000-0000-0000000000e1') $$, '42501', null,
  'anon no puede vincular');

---------------------------------------------------------------- tendero O vincula
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000002","role":"authenticated"}', true);

select throws_ok($$ select count(*) from directorio_tiendas $$, '42501', null, 'authenticated no lee el directorio directo');
select throws_ok($$ select vincular_directorio('cccccccc-0000-0000-0000-0000000000e4') $$, 'P0001',
  'Esta tienda ya está activada en Cartoncitos.', 'rechaza vincular una ficha ya ligada a otra tienda');
select lives_ok($$ select vincular_directorio('cccccccc-0000-0000-0000-0000000000e1') $$, 'vincula su ficha');
select results_eq(
  $$ select lat, lng, direccion from tiendas where id = 'cccccccc-0000-0000-0000-0000000000a2' $$,
  $$ values (25.441::double precision, -102.181::double precision, 'Madero 10, Centro, 27980'::text) $$,
  'copia ubicación y dirección a la tienda');
reset role;

select is((select tienda_id from directorio_tiendas where id = 'cccccccc-0000-0000-0000-0000000000e1'),
  'cccccccc-0000-0000-0000-0000000000a2'::uuid, 'la ficha queda ligada a la tienda');
select is((mapa_resumen()->'directorio'->0->>'vinculadas')::int, 2, 'el resumen cuenta la nueva vinculada');
select ok(not exists (select 1 from mapa_puntos(25.3, -102.3, 25.6, -102.0) where id = 'cccccccc-0000-0000-0000-0000000000e1'),
  'ya vinculada, deja de salir como directorio');

select * from finish();
rollback;
