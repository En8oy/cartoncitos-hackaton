begin;
select plan(6);

select has_table('public', 'latidos', 'existe la tabla latidos');

set local role anon;
select throws_ok($$ select * from public.latidos $$, '42501', null, 'anon no lee latidos directo');
select is((public.latido('prueba') ->> 'nuevo')::boolean, true, 'el primer latido se guarda');
select is((public.latido('prueba') ->> 'nuevo')::boolean, false, 'un segundo latido en 10 min no se guarda');
reset role;

select is((select count(*)::int from public.latidos), 1, 'queda un solo registro');

insert into public.latidos (creado_at, origen) values (now() - interval '100 days', 'viejo');
update public.latidos set creado_at = now() - interval '11 minutes' where origen = 'prueba';
select public.latido('prueba');
select is((select count(*)::int from public.latidos where origen = 'viejo'), 0, 'borra latidos de más de 90 días');

select * from finish();
rollback;
