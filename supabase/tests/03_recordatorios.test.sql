begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, instance_id, aud, role, email) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'r@test.mx'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'o@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('bbbbbbbb-0000-0000-0000-0000000000aa', 'bbbbbbbb-0000-0000-0000-000000000001', 'Tienda R'),
  ('bbbbbbbb-0000-0000-0000-0000000000bb', 'bbbbbbbb-0000-0000-0000-000000000002', 'Otra');

-- d1: le toca hoy · d2: paga mañana · d3: 6 días de atraso · d4: 4 días de atraso
-- d5: le toca hoy pero retiró el consentimiento · d6: sin saldo
insert into clientes (id, tienda_id, nivel_id, nombre, telefono, acepta_whatsapp, whatsapp_retirado_at)
select ('bbbbbbbb-0000-0000-0000-0000000000d' || n)::uuid, 'bbbbbbbb-0000-0000-0000-0000000000aa',
  (select id from niveles where tienda_id = 'bbbbbbbb-0000-0000-0000-0000000000aa' and orden = 2),
  'Cliente ' || n, '+52550000010' || n, true, case when n = 5 then now() end
from generate_series(1, 6) n;
insert into movimientos (cliente_id, tipo, monto_centavos)
select ('bbbbbbbb-0000-0000-0000-0000000000d' || n)::uuid, 'fiado', 5000 from generate_series(1, 5) n;

delete from periodos where cliente_id in (select id from clientes where tienda_id = 'bbbbbbbb-0000-0000-0000-0000000000aa');
insert into periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos) values
  ('bbbbbbbb-0000-0000-0000-0000000000d1', hoy_mx() - 7, hoy_mx(), 5000),
  ('bbbbbbbb-0000-0000-0000-0000000000d3', hoy_mx() - 20, hoy_mx() - 6, 5000),
  ('bbbbbbbb-0000-0000-0000-0000000000d4', hoy_mx() - 20, hoy_mx() - 4, 5000),
  ('bbbbbbbb-0000-0000-0000-0000000000d5', hoy_mx() - 7, hoy_mx(), 5000);
update clientes set proxima_fecha_pago = hoy_mx() + 1 where id = 'bbbbbbbb-0000-0000-0000-0000000000d2';

create temp table c as select * from candidatos_recordatorio('bbbbbbbb-0000-0000-0000-0000000000aa');

select is((select tipo from c where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d1'), 'dia', 'le toca hoy: recordatorio del día');
select is((select tipo from c where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d2'), 'previo', 'paga mañana: aviso previo');
select is((select tipo from c where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d3'), 'atraso', '6 días de atraso: aviso');
select ok(not exists (select 1 from c where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d4'), '4 días de atraso: hoy no');
select ok(not exists (select 1 from c where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d5'), 'sin consentimiento: nunca');
select ok(not exists (select 1 from c where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d6'), 'sin saldo: nunca');

-- Ya enviado hoy: no se repite.
insert into recordatorios (tienda_id, cliente_id, tipo, fecha, telefono, saldo_centavos)
values ('bbbbbbbb-0000-0000-0000-0000000000aa', 'bbbbbbbb-0000-0000-0000-0000000000d1', 'dia', hoy_mx(), '+525500000101', 5000);
select ok(not exists (select 1 from candidatos_recordatorio('bbbbbbbb-0000-0000-0000-0000000000aa')
  where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d1'), 'un recordatorio por tipo y día');

-- Baja por SMS.
select is(baja_recordatorios_por_telefono('+525500000102'), 1, 'BAJA retira el consentimiento');
select ok(not exists (select 1 from candidatos_recordatorio('bbbbbbbb-0000-0000-0000-0000000000aa')
  where cliente_id = 'bbbbbbbb-0000-0000-0000-0000000000d2'), 'después de la baja ya no recibe');

-- Permisos: el tendero solo ve sus recordatorios y no puede ejecutar las funciones internas.
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*)::int from recordatorios), 0, 'otra tienda no ve recordatorios ajenos');
select throws_ok($$ select * from candidatos_recordatorio(null) $$, '42501', null, 'authenticated no ejecuta candidatos');
reset role;

select * from finish();
rollback;
