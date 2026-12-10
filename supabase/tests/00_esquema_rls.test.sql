begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Dos tiendas (A y B) con un cliente cada una.
insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.mx'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.mx');

insert into tiendas (id, user_id, nombre) values
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tienda A'),
  ('bbbbbbbb-0000-0000-0000-0000000000bb', 'bbbbbbbb-0000-0000-0000-000000000001', 'Tienda B');

select is((select count(*)::int from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa'), 4,
  'el trigger siembra 4 niveles');

insert into clientes (id, tienda_id, nivel_id, nombre, telefono) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   (select id from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa' and orden = 1), 'Cliente A', '+525500000001'),
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000bb',
   (select id from niveles where tienda_id = 'bbbbbbbb-0000-0000-0000-0000000000bb' and orden = 1), 'Cliente B', '+525500000002');

select is((select proxima_fecha_pago from clientes where id = 'aaaaaaaa-0000-0000-0000-0000000000c1'),
  hoy_mx() + 15, 'alta: proxima_fecha_pago = hoy + 15 (quincenal)');
select is((select count(*)::int from periodos where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c1'
            and inicio = hoy_mx() and monto_esperado_centavos = 0), 1, 'alta: abre el primer periodo');
select ok((select token_publico ~ '^[A-Za-z0-9_-]{22}$' from clientes where id = 'aaaaaaaa-0000-0000-0000-0000000000c1'),
  'token de 128 bits en base64url sin =');

insert into movimientos (cliente_id, tipo, monto_centavos, nota, nota_visible) values
  ('bbbbbbbb-0000-0000-0000-0000000000c1', 'fiado', 1000, 'secreto B', false);

-- Como tendero A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select is((select count(*)::int from tiendas), 1, 'A solo ve su tienda');
select is((select count(*)::int from clientes), 1, 'A solo ve sus clientes');
select is((select count(*)::int from saldos_clientes), 1, 'A solo ve sus saldos');
select is((select count(*)::int from movimientos), 0, 'A no ve movimientos de B');
select is((select count(*)::int from niveles), 4, 'A solo ve sus niveles');
select throws_ok($$ select count(*) from eventos_pey $$, '42501', null, 'eventos_pey cerrada al front');

select throws_ok(
  $$ insert into movimientos (cliente_id, tipo, monto_centavos) values ('bbbbbbbb-0000-0000-0000-0000000000c1', 'fiado', 100) $$,
  '42501', null, 'A no puede fiar a un cliente de B');

select throws_ok(
  $$ insert into clientes (tienda_id, nivel_id, nombre, telefono, acepta_whatsapp)
     values ('bbbbbbbb-0000-0000-0000-0000000000bb',
             (select id from niveles limit 1), 'X', '+525500000009', true) $$,
  null, null, 'A no puede crear clientes en B');

select throws_ok(
  $$ insert into movimientos (cliente_id, tipo, monto_centavos, cobro_id)
     values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'abono', 100, gen_random_uuid()) $$,
  null, null, 'el tendero no inserta abonos');

update clientes set nombre = 'hackeado' where id = 'bbbbbbbb-0000-0000-0000-0000000000c1';
update tiendas set es_demo = true;

select throws_ok($$ select reset_demo() $$, 'P0001', 'Solo la tienda demo se puede restablecer.',
  'reset_demo rechaza tiendas que no son demo');

select throws_ok($$ select registrar_pago('x', 100, '{}') $$, '42501', null, 'registrar_pago no expuesta');
select throws_ok($$ select cartoncito_publico('x') $$, '42501', null, 'cartoncito_publico no expuesta');
select throws_ok($$ select reset_demo_interno() $$, '42501', null, 'reset_demo_interno no expuesta');
select throws_ok($$ select hoy_mx() $$, '42501', null, 'hoy_mx no expuesta');

select throws_ok($$ select regenerar_token('bbbbbbbb-0000-0000-0000-0000000000c1') $$, 'P0002', 'No encontrado',
  'regenerar_token no sirve con clientes de otra tienda');
select lives_ok($$ select regenerar_token('aaaaaaaa-0000-0000-0000-0000000000c1') $$, 'regenerar_token propio');

-- Consentimiento: obligatorio en el alta y el tendero no lo cambia después.
select throws_ok(
  $$ insert into clientes (tienda_id, nivel_id, nombre, telefono)
     values ('aaaaaaaa-0000-0000-0000-0000000000aa',
             (select id from niveles order by orden limit 1), 'Sin permiso', '+525500000010') $$,
  'P0001', 'Confirma que el cliente aceptó recibir su link y recordatorios.',
  'no se da de alta un cliente sin consentimiento');
select lives_ok(
  $$ insert into clientes (tienda_id, nivel_id, nombre, telefono, acepta_whatsapp)
     values ('aaaaaaaa-0000-0000-0000-0000000000aa',
             (select id from niveles order by orden limit 1), 'Con permiso', '+525500000011', true) $$,
  'alta con consentimiento');
update clientes set whatsapp_retirado_at = now(), acepta_whatsapp = false where nombre = 'Con permiso';
select is((select whatsapp_permitido from saldos_clientes where nombre = 'Con permiso'), true,
  'el tendero no puede cambiar el consentimiento');

-- Como anon: nada.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select count(*) from clientes $$, '42501', null, 'anon no lee clientes');
select throws_ok($$ select count(*) from saldos_clientes $$, '42501', null, 'anon no lee la vista');

reset role;
select is((select nombre from clientes where id = 'bbbbbbbb-0000-0000-0000-0000000000c1'), 'Cliente B',
  'A no pudo editar al cliente de B');
select is((select es_demo from tiendas where id = 'aaaaaaaa-0000-0000-0000-0000000000aa'), false,
  'el front no puede marcar es_demo');

select * from finish();
rollback;
