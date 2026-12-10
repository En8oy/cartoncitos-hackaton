begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email) values
  ('cccccccc-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ca@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('cccccccc-0000-0000-0000-0000000000aa', 'cccccccc-0000-0000-0000-000000000001', 'Tienda CA');

-- e1: le toca hoy, debía 50, abonó 20 · e2: paga mañana · e3: 12 días de atraso, dos periodos sin pagar
insert into clientes (id, tienda_id, nivel_id, nombre, telefono, acepta_whatsapp)
select ('cccccccc-0000-0000-0000-0000000000e' || n)::uuid, 'cccccccc-0000-0000-0000-0000000000aa',
  (select id from niveles where tienda_id = 'cccccccc-0000-0000-0000-0000000000aa' and orden = 2),
  'Cliente ' || n, '+52550000020' || n, true
from generate_series(1, 3) n;
insert into movimientos (cliente_id, tipo, monto_centavos, nota) values
  ('cccccccc-0000-0000-0000-0000000000e1', 'fiado', 8000, null),
  ('cccccccc-0000-0000-0000-0000000000e1', 'ajuste', 2000, 'Pagó en efectivo'),
  ('cccccccc-0000-0000-0000-0000000000e2', 'fiado', 5000, null),
  ('cccccccc-0000-0000-0000-0000000000e3', 'fiado', 9000, null);

delete from periodos where cliente_id in (select id from clientes where tienda_id = 'cccccccc-0000-0000-0000-0000000000aa');
insert into periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos) values
  ('cccccccc-0000-0000-0000-0000000000e1', hoy_mx() - 7, hoy_mx(), 5000),
  ('cccccccc-0000-0000-0000-0000000000e3', hoy_mx() - 20, hoy_mx() - 12, 3000),
  ('cccccccc-0000-0000-0000-0000000000e3', hoy_mx() - 12, hoy_mx() - 6, 7000);
update clientes set proxima_fecha_pago = hoy_mx() + 1 where id = 'cccccccc-0000-0000-0000-0000000000e2';

select is(monto_vencido('cccccccc-0000-0000-0000-0000000000e1'), 3000, 'le toca hoy: lo esperado menos lo abonado');
select is(monto_vencido('cccccccc-0000-0000-0000-0000000000e3'), 7000, 'varios periodos: el mayor, no la suma');
select is(monto_vencido('cccccccc-0000-0000-0000-0000000000e2'), 0, 'sin periodo vencido: nada');

-- El cobro automático exige teléfono verificado (migración 19).
update clientes set telefono_verificado_at = now() where tienda_id = 'cccccccc-0000-0000-0000-0000000000aa';

create temp table c as select * from candidatos_recordatorio('cccccccc-0000-0000-0000-0000000000aa');
select is((select monto_cobro_centavos from c where cliente_id = 'cccccccc-0000-0000-0000-0000000000e1'), 3000, 'día de pago trae monto a cobrar');
select is((select monto_cobro_centavos from c where cliente_id = 'cccccccc-0000-0000-0000-0000000000e3'), 7000, 'atraso trae monto a cobrar');
select is((select monto_cobro_centavos from c where cliente_id = 'cccccccc-0000-0000-0000-0000000000e2'), null, 'aviso previo no cobra');
select is((select bool_and(cobro_automatico) from c), true, 'cobro automático activo por omisión');

set local role authenticated;
select throws_ok($$ select public.monto_vencido('cccccccc-0000-0000-0000-0000000000e1') $$, '42501', null, 'authenticated no ejecuta monto_vencido');
reset role;

select * from finish();
rollback;
