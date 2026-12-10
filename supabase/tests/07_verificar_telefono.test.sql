begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email) values
  ('dddddddd-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vt@test.mx');
insert into tiendas (id, user_id, nombre) values
  ('dddddddd-0000-0000-0000-0000000000aa', 'dddddddd-0000-0000-0000-000000000001', 'Tienda VT');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000001","role":"authenticated"}';

-- El tendero no puede darlo de alta ya verificado.
insert into clientes (id, tienda_id, nivel_id, nombre, telefono, acepta_whatsapp, telefono_verificado_at)
values ('dddddddd-0000-0000-0000-0000000000f1', 'dddddddd-0000-0000-0000-0000000000aa',
  (select id from niveles where tienda_id = 'dddddddd-0000-0000-0000-0000000000aa' order by orden limit 1),
  'Vero', '+525500000301', true, now());
select is((select telefono_verificado_at from clientes where id = 'dddddddd-0000-0000-0000-0000000000f1'), null, 'alta: sin verificar aunque lo mande el tendero');

update clientes set telefono_verificado_at = now() where id = 'dddddddd-0000-0000-0000-0000000000f1';
select is((select telefono_verificado_at from clientes where id = 'dddddddd-0000-0000-0000-0000000000f1'), null, 'el tendero no puede marcarlo verificado');
select throws_ok($$ select * from verificaciones_telefono $$, '42501', null, 'el tendero no lee los códigos');
reset role;

-- La Edge Function (service_role / postgres) sí lo marca.
update clientes set telefono_verificado_at = now() where id = 'dddddddd-0000-0000-0000-0000000000f1';
select isnt((select telefono_verificado_at from clientes where id = 'dddddddd-0000-0000-0000-0000000000f1'), null, 'el servidor lo marca verificado');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000001","role":"authenticated"}';
update clientes set nombre = 'Verónica' where id = 'dddddddd-0000-0000-0000-0000000000f1';
select isnt((select telefono_verificado_at from clientes where id = 'dddddddd-0000-0000-0000-0000000000f1'), null, 'editar otro dato no quita la verificación');
update clientes set telefono = '+525500000302' where id = 'dddddddd-0000-0000-0000-0000000000f1';
select is((select telefono_verificado_at from clientes where id = 'dddddddd-0000-0000-0000-0000000000f1'), null, 'cambiar el número quita la verificación');
reset role;

-- Sin verificar: recordatorio sí, cobro automático no.
insert into movimientos (cliente_id, tipo, monto_centavos) values ('dddddddd-0000-0000-0000-0000000000f1', 'fiado', 5000);
delete from periodos where cliente_id = 'dddddddd-0000-0000-0000-0000000000f1';
insert into periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos)
values ('dddddddd-0000-0000-0000-0000000000f1', hoy_mx() - 7, hoy_mx(), 5000);
select is((select monto_cobro_centavos from candidatos_recordatorio('dddddddd-0000-0000-0000-0000000000aa')
  where cliente_id = 'dddddddd-0000-0000-0000-0000000000f1' and tipo = 'dia'), null, 'sin verificar: recordatorio sin cobro CoDi');

select * from finish();
rollback;
