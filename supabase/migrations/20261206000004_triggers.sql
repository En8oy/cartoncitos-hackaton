-- Triggers y reglas en la base.

-- Saldo de un cliente (interna).
create or replace function public.saldo_cliente(p_cliente_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(case tipo when 'fiado' then monto_centavos else -monto_centavos end), 0)::int
  from public.movimientos
  where cliente_id = p_cliente_id
$$;

-- Siembra los 4 niveles por omisión de una tienda (interna).
create or replace function public.sembrar_niveles(p_tienda_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.niveles (tienda_id, nombre, limite_centavos, orden) values
    (p_tienda_id, 'Principiante', 50000, 1),
    (p_tienda_id, 'Intermedio', 100000, 2),
    (p_tienda_id, 'Grande', 200000, 3),
    (p_tienda_id, 'Cliente fiel', 400000, 4)
$$;

---------------------------------------------------------------- tiendas
-- Desde el front (authenticated/anon) no se puede marcar es_demo ni cambiar user_id.
-- Es "security invoker" a propósito: current_user distingue al front de las funciones internas.
create or replace function public.tg_tiendas_proteger()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.es_demo := false;
      new.created_at := now();
    else
      new.es_demo := old.es_demo;
      new.user_id := old.user_id;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end
$$;

create trigger tiendas_proteger
before insert or update on public.tiendas
for each row execute function public.tg_tiendas_proteger();

create or replace function public.tg_tiendas_sembrar_niveles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.sembrar_niveles(new.id);
  return new;
end
$$;

create trigger tiendas_sembrar_niveles
after insert on public.tiendas
for each row execute function public.tg_tiendas_sembrar_niveles();

---------------------------------------------------------------- clientes
-- Desde el front el token solo cambia con la RPC regenerar_token.
create or replace function public.tg_clientes_proteger()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.token_publico := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
      new.created_at := now();
    else
      new.token_publico := old.token_publico;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end
$$;

create trigger clientes_proteger
before insert or update on public.clientes
for each row execute function public.tg_clientes_proteger();

-- Alta/cambio: el nivel debe ser de la misma tienda; en alta se fija proxima_fecha_pago.
create or replace function public.tg_clientes_antes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.tienda_id <> old.tienda_id then
    raise exception using errcode = 'P0001', message = 'No se puede cambiar la tienda del cliente.';
  end if;
  if tg_op = 'INSERT' or new.nivel_id <> old.nivel_id then
    if not exists (select 1 from public.niveles where id = new.nivel_id and tienda_id = new.tienda_id) then
      raise exception using errcode = 'P0001', message = 'Ese nivel no es de esta tienda.';
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.proxima_fecha_pago := public.siguiente_fecha(public.hoy_mx(), new.frecuencia_pago);
  end if;
  return new;
end
$$;

create trigger clientes_antes
before insert or update on public.clientes
for each row execute function public.tg_clientes_antes();

-- Alta: abre el primer periodo.
create or replace function public.tg_clientes_primer_periodo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos)
  values (new.id, public.hoy_mx(), new.proxima_fecha_pago, 0);
  return new;
end
$$;

create trigger clientes_primer_periodo
after insert on public.clientes
for each row execute function public.tg_clientes_primer_periodo();

---------------------------------------------------------------- movimientos
-- Límite de fiado. Security invoker: con RLS, un cliente ajeno no se encuentra
-- y el insert lo rechaza la política (sin filtrar el disponible de otra tienda).
create or replace function public.tg_movimientos_limite()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_activo boolean;
  v_limite int;
  v_saldo bigint;
  v_disponible bigint;
begin
  if current_user in ('authenticated', 'anon') then
    new.created_at := now();
  end if;

  if new.tipo <> 'fiado' then
    return new;
  end if;

  select c.activo, n.limite_centavos
    into v_activo, v_limite
  from public.clientes c
  join public.niveles n on n.id = c.nivel_id
  where c.id = new.cliente_id
  for update of c;

  if not found then
    return new;
  end if;

  if not v_activo then
    raise exception using
      errcode = 'P0001',
      message = 'Este cliente está archivado.',
      detail = '{"codigo":"CLIENTE_ARCHIVADO"}';
  end if;

  select coalesce(sum(case tipo when 'fiado' then monto_centavos else -monto_centavos end), 0)
    into v_saldo
  from public.movimientos
  where cliente_id = new.cliente_id;

  if v_saldo + new.monto_centavos > v_limite then
    v_disponible := greatest(v_limite - v_saldo, 0);
    raise exception using
      errcode = 'P0001',
      message = format('Pasa el límite. Le quedan $%s disponibles.',
                       to_char(v_disponible / 100.0, 'FM999,999,990.00')),
      detail = jsonb_build_object('codigo', 'LIMITE_EXCEDIDO', 'disponible_centavos', v_disponible)::text;
  end if;

  return new;
end
$$;

create trigger movimientos_limite
before insert on public.movimientos
for each row execute function public.tg_movimientos_limite();

-- Abonos y ajustes recalculan los periodos.
create or replace function public.tg_movimientos_recalcular()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.tipo in ('abono', 'ajuste') then
    perform public.recalcular_periodos(new.cliente_id);
  end if;
  return new;
end
$$;

create trigger movimientos_recalcular
after insert on public.movimientos
for each row execute function public.tg_movimientos_recalcular();

-- Borrado: solo fiados de menos de 10 minutos. Los borrados en cascada
-- (al borrar un cliente o al restablecer el demo) sí pasan.
create or replace function public.tg_movimientos_borrar()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 then
    return old;
  end if;
  if old.tipo <> 'fiado' then
    raise exception using errcode = 'P0001', message = 'Los abonos y ajustes no se pueden borrar.';
  end if;
  if old.created_at <= now() - interval '10 minutes' then
    raise exception using errcode = 'P0001',
      message = 'Ya pasaron 10 minutos. Corrígelo con un ajuste.';
  end if;
  return old;
end
$$;

create trigger movimientos_borrar
before delete on public.movimientos
for each row execute function public.tg_movimientos_borrar();

-- Abonos y ajustes son inmutables.
create or replace function public.tg_movimientos_inmutables()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.tipo in ('abono', 'ajuste') then
    raise exception using errcode = 'P0001', message = 'Los abonos y ajustes no se pueden modificar.';
  end if;
  return new;
end
$$;

create trigger movimientos_inmutables
before update on public.movimientos
for each row execute function public.tg_movimientos_inmutables();
