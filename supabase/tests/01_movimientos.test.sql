begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tienda A');
-- Principiante: límite $500.
insert into clientes (id, tienda_id, nivel_id, nombre, telefono) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   (select id from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa' and orden = 1), 'Cliente A', '+525500000001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$ insert into movimientos (id, cliente_id, tipo, monto_centavos)
     values ('00000000-0000-0000-0000-00000000f001', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 40000) $$,
  'fiado dentro del límite (insert directo como authenticated)');

select throws_ok(
  $$ insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 15000) $$,
  'P0001', 'Pasa el límite. Le quedan $100.00 disponibles.', 'fiado sobre el límite se rechaza');

-- El detail lleva el JSON con el disponible.
create temp table detalle (d text) on commit drop;
do $$
declare v text;
begin
  insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 15000);
exception when others then
  get stacked diagnostics v = pg_exception_detail;
  insert into detalle values (v);
end $$;
select is((select d::jsonb from detalle), '{"codigo":"LIMITE_EXCEDIDO","disponible_centavos":10000}'::jsonb,
  'detail con codigo y disponible_centavos');

select lives_ok(
  $$ insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 10000) $$,
  'fiado justo hasta el límite');

select throws_ok(
  $$ insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'ajuste', 500) $$,
  '23514', null, 'ajuste sin nota se rechaza');
select lives_ok(
  $$ insert into movimientos (id, cliente_id, tipo, monto_centavos, nota)
     values ('00000000-0000-0000-0000-00000000a001', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'ajuste', 500, 'Se anotó de más') $$,
  'ajuste con nota');

-- Borrar fiado < 10 min sí; ajuste nunca.
select lives_ok($$ delete from movimientos where id = '00000000-0000-0000-0000-00000000f001' $$, 'borra fiado reciente');
select is((select count(*)::int from movimientos where id = '00000000-0000-0000-0000-00000000f001'), 0, 'el fiado reciente se borró');

-- Fiado de hace 11 minutos: no se borra.
reset role;
insert into movimientos (id, cliente_id, tipo, monto_centavos, created_at)
values ('00000000-0000-0000-0000-00000000f002', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 100, now() - interval '11 minutes');
set local role authenticated;
delete from movimientos where id = '00000000-0000-0000-0000-00000000f002';
select is((select count(*)::int from movimientos where id = '00000000-0000-0000-0000-00000000f002'), 1,
  'un fiado de más de 10 minutos no se borra');

delete from movimientos where id = '00000000-0000-0000-0000-00000000a001';
select is((select count(*)::int from movimientos where id = '00000000-0000-0000-0000-00000000a001'), 1,
  'un ajuste no se borra desde el front');

-- Ni con service role (trigger).
reset role;
select throws_ok($$ delete from movimientos where id = '00000000-0000-0000-0000-00000000a001' $$,
  'P0001', 'Los abonos y ajustes no se pueden borrar.', 'el trigger impide borrar ajustes');
select throws_ok($$ update movimientos set monto_centavos = 1 where id = '00000000-0000-0000-0000-00000000a001' $$,
  'P0001', 'Los abonos y ajustes no se pueden modificar.', 'el trigger impide editar ajustes');

-- Archivado: no se fía.
update clientes set activo = false where id = 'aaaaaaaa-0000-0000-0000-0000000000c1';
select throws_ok(
  $$ insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 100) $$,
  'P0001', 'Este cliente está archivado.', 'no se fía a un cliente archivado');

select * from finish();
rollback;
