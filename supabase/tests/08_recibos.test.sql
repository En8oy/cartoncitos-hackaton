begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email) values
  ('eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 're@test.mx'),
  ('eeeeeeee-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ro@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('eeeeeeee-0000-0000-0000-0000000000aa', 'eeeeeeee-0000-0000-0000-000000000001', 'Tienda RE'),
  ('eeeeeeee-0000-0000-0000-0000000000bb', 'eeeeeeee-0000-0000-0000-000000000002', 'Otra RE');
insert into clientes (id, tienda_id, nivel_id, nombre, telefono, acepta_whatsapp)
values ('eeeeeeee-0000-0000-0000-0000000000c1', 'eeeeeeee-0000-0000-0000-0000000000aa',
  (select id from niveles where tienda_id = 'eeeeeeee-0000-0000-0000-0000000000aa' order by orden limit 1),
  'Rita', '+525500000401', true);
insert into movimientos (cliente_id, tipo, monto_centavos) values ('eeeeeeee-0000-0000-0000-0000000000c1', 'fiado', 5000);
insert into cobros (id, tienda_id, cliente_id, monto_centavos, pey_id, origen)
values ('eeeeeeee-0000-0000-0000-0000000000d1', 'eeeeeeee-0000-0000-0000-0000000000aa',
  'eeeeeeee-0000-0000-0000-0000000000c1', 2000, 'PEY-RE-1', 'tienda');

create temp table r as select registrar_pago('PEY-RE-1', 2000, '{}'::jsonb, 'TX-RE-1') as j;
select is((select j ->> 'estado' from r), 'aplicado', 'el pago se aplica');
select is((select (j ->> 'movimiento_id')::uuid from r),
  (select id from movimientos where pey_transaccion_id = 'TX-RE-1'), 'devuelve el abono creado');
select is((select registrar_pago('PEY-RE-1', 2000, '{}'::jsonb, 'TX-RE-1') ->> 'movimiento_id'), null,
  'aviso repetido: sin abono, no hay recibo');

insert into recibos (tienda_id, cliente_id, movimiento_id, telefono, monto_centavos, saldo_centavos)
select 'eeeeeeee-0000-0000-0000-0000000000aa', 'eeeeeeee-0000-0000-0000-0000000000c1', (j ->> 'movimiento_id')::uuid,
  '+525500000401', 2000, 3000 from r;
select throws_ok($$ insert into recibos (tienda_id, cliente_id, movimiento_id, telefono, monto_centavos, saldo_centavos)
  select tienda_id, cliente_id, movimiento_id, telefono, monto_centavos, saldo_centavos from recibos limit 1 $$,
  '23505', null, 'un recibo por abono');

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*)::int from recibos), 0, 'otra tienda no ve recibos ajenos');
reset role;

select * from finish();
rollback;
