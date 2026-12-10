begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tienda A');
insert into clientes (id, tienda_id, nivel_id, nombre, telefono) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   (select id from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa' and orden = 2), 'Cliente 1', '+525500000001'),
  ('aaaaaaaa-0000-0000-0000-0000000000c2', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   (select id from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa' and orden = 2), 'Cliente 2', '+525500000002');

insert into movimientos (cliente_id, tipo, monto_centavos, nota, nota_visible) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 5000, 'Nota privada', false),
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'fiado', 3000, 'Nota visible', true);

-------------------------------------------------- registrar_pago
insert into cobros (id, tienda_id, cliente_id, monto_centavos, pey_id, origen) values
  ('00000000-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   'aaaaaaaa-0000-0000-0000-0000000000c1', 8000, 'sim_1', 'tienda');

select is((registrar_pago('sim_1', 8000, '{"tipo":"pago"}')) ->> 'estado', 'aplicado', 'primer aviso: aplicado');
select is((registrar_pago('sim_1', 8000, '{"tipo":"pago"}')) ->> 'estado', 'repetido', 'segundo aviso: repetido');
select is((select count(*)::int from movimientos where cobro_id = '00000000-0000-0000-0000-0000000000b1'), 1,
  'el aviso repetido no duplica el abono');
select is((select estado from cobros where id = '00000000-0000-0000-0000-0000000000b1'), 'pagado', 'cobro pagado');
select is((select count(*)::int from eventos_pey where pey_id = 'sim_1'), 2, 'ambos avisos quedan en eventos_pey');
select is((registrar_pago('no_existe', 100, '{}')) ->> 'estado', 'desconocido', 'pey_id desconocido');

-- Pey: un QR puede pagarse varias veces; cada transactionId es un abono.
insert into clientes (id, tienda_id, nivel_id, nombre, telefono) values
  ('aaaaaaaa-0000-0000-0000-0000000000c9', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   (select id from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa' and orden = 2), 'Cliente QR', '+525500000009');
insert into cobros (id, tienda_id, cliente_id, monto_centavos, pey_id, origen) values
  ('00000000-0000-0000-0000-0000000000b9', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   'aaaaaaaa-0000-0000-0000-0000000000c9', 1000, 'AB12CD34EF', 'tienda');
insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c9', 'fiado', 5000);
select is((registrar_pago('ab12cd34ef', 1000, '{"tipo":"codi.qr.payment_received"}', 'TX1')) ->> 'estado', 'aplicado',
  'pago real con transacción (id en otra capitalización)');
select is((registrar_pago('AB12CD34EF', 1000, '{}', 'TX1')) ->> 'estado', 'repetido', 'misma transacción: repetido');
select is((registrar_pago('AB12CD34EF', 500, '{}', 'TX2')) ->> 'estado', 'aplicado', 'segundo pago al mismo QR: aplicado');
select is((select count(*)::int from movimientos where cobro_id = '00000000-0000-0000-0000-0000000000b9'), 2,
  'dos transacciones, dos abonos');
select is((select monto_pagado_centavos from cobros where id = '00000000-0000-0000-0000-0000000000b9'), 1500,
  'el cobro suma lo pagado');
select is((select count(*)::int from eventos_pey where pey_id = 'no_existe'), 1, 'el aviso desconocido se guarda');
select is((select saldo_centavos from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c1'), 0, 'saldo en 0');

-- Cobro expirado que se paga: saldo a favor.
insert into cobros (id, tienda_id, cliente_id, monto_centavos, pey_id, origen, estado) values
  ('00000000-0000-0000-0000-0000000000b2', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   'aaaaaaaa-0000-0000-0000-0000000000c1', 3000, 'sim_2', 'tienda', 'expirado');
select is((registrar_pago('sim_2', 3000, '{}')) ->> 'estado', 'aplicado', 'cobro expirado se aplica');
select is((select estado from cobros where id = '00000000-0000-0000-0000-0000000000b2'), 'pagado', 'expirado pasa a pagado');
select is((select saldo_centavos from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c1'), -3000,
  'cobro expirado pagado deja saldo negativo (a favor)');

-------------------------------------------------- cartoncito_publico
select is(
  (select count(*)::int from jsonb_array_elements(
     cartoncito_publico((select token_publico from clientes where id = 'aaaaaaaa-0000-0000-0000-0000000000c1')) -> 'movimientos') m
   where m ->> 'nota' = 'Nota privada'), 0, 'cartoncito_publico no devuelve notas privadas');
select is(
  (select count(*)::int from jsonb_array_elements(
     cartoncito_publico((select token_publico from clientes where id = 'aaaaaaaa-0000-0000-0000-0000000000c1')) -> 'movimientos') m
   where m ->> 'nota' = 'Nota visible'), 1, 'cartoncito_publico sí devuelve notas visibles');
select is(cartoncito_publico('token-que-no-existe'), null, 'token inexistente: null');
update clientes set activo = false where id = 'aaaaaaaa-0000-0000-0000-0000000000c2';
select is(cartoncito_publico((select token_publico from clientes where id = 'aaaaaaaa-0000-0000-0000-0000000000c2')), null,
  'cliente archivado: null');
update clientes set activo = true where id = 'aaaaaaaa-0000-0000-0000-0000000000c2';

-------------------------------------------------- vencido, dias_atraso, toca_hoy
-- Cliente 2: saldo $100, un periodo vencido hace 3 días y el abierto vence hoy.
insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c2', 'fiado', 10000);
delete from periodos where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c2';
insert into periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos) values
  ('aaaaaaaa-0000-0000-0000-0000000000c2', hoy_mx() - 18, hoy_mx() - 3, 10000),
  ('aaaaaaaa-0000-0000-0000-0000000000c2', hoy_mx() - 3, hoy_mx(), 10000);

select is((select dias_atraso from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c2'), 3, 'dias_atraso = 3');
select ok((select vencido from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c2'), 'vencido');
select ok((select toca_hoy from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c2'), 'toca_hoy antes del cron');

select is((recordatorios_diarios() ->> 'cerrados')::int, 1, 'recordatorios_diarios cierra 1 periodo');
select is((select proxima_fecha_pago from clientes where id = 'aaaaaaaa-0000-0000-0000-0000000000c2'), hoy_mx() + 15,
  'recorre proxima_fecha_pago');
select ok((select toca_hoy from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c2'),
  'toca_hoy sigue después del cron');
select is((select monto_esperado_centavos from periodos where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c2'
           and inicio = hoy_mx() and fecha_limite = hoy_mx() + 15), 10000, 'abre el siguiente con el saldo');
select is((recordatorios_diarios() ->> 'cerrados')::int, 0, 'correr dos veces el mismo día no duplica');

-------------------------------------------------- simular_dia_de_pago (como tendero)
-- Cliente 3 nuevo con saldo: su primer periodo vence en 15 días.
insert into clientes (id, tienda_id, nivel_id, nombre, telefono) values
  ('aaaaaaaa-0000-0000-0000-0000000000c3', 'aaaaaaaa-0000-0000-0000-0000000000aa',
   (select id from niveles where tienda_id = 'aaaaaaaa-0000-0000-0000-0000000000aa' and orden = 2), 'Cliente 3', '+525500000003');
insert into movimientos (cliente_id, tipo, monto_centavos) values ('aaaaaaaa-0000-0000-0000-0000000000c3', 'fiado', 2500);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select ok(
  (select simular_dia_de_pago() -> 'cobrar_hoy') @> '[{"nombre":"Cliente 3","saldo_centavos":2500}]'::jsonb,
  'simular_dia_de_pago lista al cliente con saldo en cobrar_hoy');
reset role;
select ok((select toca_hoy from saldos_clientes where cliente_id = 'aaaaaaaa-0000-0000-0000-0000000000c3'),
  'toca_hoy después de simular_dia_de_pago');

select * from finish();
rollback;
