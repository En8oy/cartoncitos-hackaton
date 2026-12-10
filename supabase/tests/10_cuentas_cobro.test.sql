begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email) values
  ('eeeeeeee-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'c1@test.mx'),
  ('eeeeeeee-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'c2@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'eeeeeeee-0000-0000-0000-000000000001', 'Tienda 1'),
  ('eeeeeeee-0000-0000-0000-0000000000a2', 'eeeeeeee-0000-0000-0000-000000000002', 'Tienda 2');

select lives_ok($$ insert into cuentas_cobro (tienda_id, titular, entidad, clabe_ultimos4)
  values ('eeeeeeee-0000-0000-0000-0000000000a1', 'Ana', 'PERSON', '1234') $$, 'se registra una cuenta');
select throws_ok($$ insert into cuentas_cobro (tienda_id, titular, entidad, clabe_ultimos4)
  values ('eeeeeeee-0000-0000-0000-0000000000a1', 'Ana', 'PERSON', '9999') $$, '23505', null, 'solo una en trámite por tienda');
select throws_ok($$ update cuentas_cobro set estado = 'activa' $$, '23514', null, 'no hay cuenta activa sin id de Pey');
select lives_ok($$ update cuentas_cobro set estado = 'activa', pey_id = 'P1' $$, 'se activa');
select lives_ok($$ insert into cuentas_cobro (tienda_id, titular, entidad, clabe_ultimos4)
  values ('eeeeeeee-0000-0000-0000-0000000000a1', 'Ana', 'PERSON', '5678') $$, 'con una activa se puede tramitar otra');
select throws_ok($$ insert into cuentas_cobro (tienda_id, titular, entidad, clabe_ultimos4)
  values ('eeeeeeee-0000-0000-0000-0000000000a2', 'Beto', 'PERSON', '012180001234567899') $$, '23514', null, 'nunca se guarda la CLABE completa');

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*)::int from cuentas_cobro), 2, 'el tendero ve las suyas');
select throws_ok($$ update cuentas_cobro set pey_id = 'OTRA' $$, '42501', null, 'el tendero no las puede cambiar');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*)::int from cuentas_cobro), 0, 'otra tienda no las ve');

select * from finish();
rollback;
