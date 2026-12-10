begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email) values
  ('ffffffff-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'wa@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('ffffffff-0000-0000-0000-0000000000aa', 'ffffffff-0000-0000-0000-000000000001', 'Tienda WA');
insert into clientes (id, tienda_id, nivel_id, nombre, telefono, acepta_whatsapp)
values ('ffffffff-0000-0000-0000-0000000000c1', 'ffffffff-0000-0000-0000-0000000000aa',
  (select id from niveles where tienda_id = 'ffffffff-0000-0000-0000-0000000000aa' order by orden limit 1),
  'Wendy', '+525500000501', true);

select lives_ok($$ insert into recordatorios (tienda_id, cliente_id, tipo, fecha, telefono, saldo_centavos, canal)
  values ('ffffffff-0000-0000-0000-0000000000aa', 'ffffffff-0000-0000-0000-0000000000c1', 'dia', current_date, '+525500000501', 100, 'whatsapp') $$,
  'un recordatorio puede salir por WhatsApp');
select lives_ok($$ insert into recordatorios (tienda_id, cliente_id, tipo, fecha, telefono, saldo_centavos)
  values ('ffffffff-0000-0000-0000-0000000000aa', 'ffffffff-0000-0000-0000-0000000000c1', 'previo', current_date, '+525500000501', 100) $$,
  'sin canal sigue siendo SMS');
select throws_ok($$ update recordatorios set canal = 'paloma' $$, '23514', null, 'canal desconocido se rechaza');
select col_default_is('public', 'recibos', 'canal', 'sms', 'recibos.canal es sms por omisión');
select col_default_is('public', 'verificaciones_telefono', 'canal', 'sms', 'verificaciones_telefono.canal es sms por omisión');

select * from finish();
rollback;
