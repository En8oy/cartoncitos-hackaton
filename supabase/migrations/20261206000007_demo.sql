-- Tienda demo: siembra y restablecimiento.

-- Contraseña del demo: secreto 'demo_password' en Vault, o el valor por omisión.
create or replace function public.demo_password()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v text;
begin
  begin
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
      into v using 'demo_password';
  exception when others then
    v := null;
  end;
  return coalesce(nullif(v, ''), 'demo-cartoncito-2026');
end
$$;

-- Guarda la contraseña del demo en Vault (la usa scripts/crear-demo.mjs).
create or replace function public.configurar_demo(p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_password is null or length(p_password) < 6 then
    raise exception using errcode = '22023', message = 'Contraseña demasiado corta.';
  end if;
  execute 'select id from vault.secrets where name = $1' into v_id using 'demo_password';
  if v_id is null then
    perform vault.create_secret(p_password, 'demo_password', 'Contraseña del usuario demo');
  else
    perform vault.update_secret(v_id, p_password);
  end if;
end
$$;

-- Movimiento de siembra con fecha en el pasado. Un abono crea su cobro pagado.
create or replace function public.demo_mov(
  p_cliente uuid, p_tipo text, p_monto int, p_dias numeric,
  p_nota text default null, p_visible boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ts timestamptz := now() - make_interval(secs => p_dias * 86400);
  v_tienda uuid;
  v_cobro uuid;
begin
  if p_tipo = 'abono' then
    select tienda_id into v_tienda from public.clientes where id = p_cliente;
    insert into public.cobros (tienda_id, cliente_id, monto_centavos, monto_pagado_centavos, estado,
                               pey_id, origen, created_at, expira_at, pagado_at)
    values (v_tienda, p_cliente, p_monto, p_monto, 'pagado', 'demo-' || gen_random_uuid(),
            'tienda', v_ts - interval '2 minutes', v_ts + interval '13 minutes', v_ts)
    returning id into v_cobro;
    p_nota := coalesce(p_nota, 'Abono con CoDi');
  end if;
  insert into public.movimientos (cliente_id, tipo, monto_centavos, nota, nota_visible, cobro_id, created_at)
  values (p_cliente, p_tipo, p_monto, p_nota, p_visible, v_cobro, v_ts);
end
$$;

-- Periodo de siembra: días relativos a hoy (negativo = pasado). p_pagado null = sin cubrir.
create or replace function public.demo_periodo(
  p_cliente uuid, p_inicio int, p_limite int, p_monto int, p_pagado int default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hoy date := public.hoy_mx();
begin
  insert into public.periodos (cliente_id, inicio, fecha_limite, monto_esperado_centavos, pagado_at, created_at)
  values (p_cliente, v_hoy + p_inicio, v_hoy + p_limite, p_monto,
          case when p_pagado is null then null
               else ((v_hoy + p_pagado)::timestamp + interval '12 hours') at time zone 'America/Mexico_City' end,
          ((v_hoy + p_inicio)::timestamp + interval '1 hour') at time zone 'America/Mexico_City');
  update public.clientes
     set proxima_fecha_pago = (select max(fecha_limite) from public.periodos where cliente_id = p_cliente)
   where id = p_cliente;
end
$$;

create or replace function public.demo_cliente(
  p_tienda uuid, p_orden int, p_nombre text, p_telefono text,
  p_frecuencia text default 'quincenal')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.clientes (tienda_id, nivel_id, nombre, telefono, frecuencia_pago, created_at)
  values (p_tienda, (select id from public.niveles where tienda_id = p_tienda and orden = p_orden),
          p_nombre, p_telefono, p_frecuencia, now() - interval '60 days')
  returning id into v_id;
  return v_id;
end
$$;

-- Resiembra la tienda demo (pg_cron cada hora y RPC reset_demo).
create or replace function public.reset_demo_interno()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  c uuid;
begin
  for t in select id, user_id from public.tiendas where es_demo loop
    delete from public.clientes where tienda_id = t.id;  -- cascada: movimientos, periodos, cobros
    delete from public.niveles where tienda_id = t.id;
    perform public.sembrar_niveles(t.id);

    update public.tiendas
       set nombre = 'Abarrotes La Esquina', telefono = '+525512345678',
           direccion = 'Calle Hidalgo 12, Centro, CDMX', place_id = null, origen = 'manual'
     where id = t.id;

    update auth.users
       set encrypted_password = extensions.crypt(public.demo_password(), extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = t.user_id;

    -- 1. Cerca del límite: $350 de $500 (guion: fiar $85 y luego pasarse).
    c := public.demo_cliente(t.id, 1, 'María López', '+525512340001');
    perform public.demo_mov(c, 'fiado', 20000, 12, 'Despensa de la semana', true);
    perform public.demo_mov(c, 'fiado', 15000, 4, 'Leche, huevo y pan', true);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -6, 9, 20000);

    -- 2. Vencido hace 9 días.
    c := public.demo_cliente(t.id, 2, 'Juan Pérez', '+525512340002');
    perform public.demo_mov(c, 'fiado', 40000, 30, 'Despensa', true);
    perform public.demo_mov(c, 'fiado', 25000, 26, 'Gas y refrescos', true);
    perform public.demo_mov(c, 'abono', 5000, 20);
    perform public.demo_mov(c, 'fiado', 18000, 8, 'Dice que paga el viernes', false);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -24, -9, 60000);
    perform public.demo_periodo(c, -9, 6, 60000);

    -- 3. Vencido hace 3 días.
    c := public.demo_cliente(t.id, 1, 'Rosa Hernández', '+525512340003');
    perform public.demo_mov(c, 'fiado', 30000, 20, 'Despensa', true);
    perform public.demo_mov(c, 'abono', 8000, 10);
    perform public.demo_mov(c, 'fiado', 6000, 2, 'Tortillas y frijol', true);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -18, -3, 30000);
    perform public.demo_periodo(c, -3, 12, 22000);

    -- 4. Le toca pagar hoy.
    c := public.demo_cliente(t.id, 3, 'Pedro Ramírez', '+525512340004');
    perform public.demo_mov(c, 'fiado', 50000, 16, 'Despensa quincenal', true);
    perform public.demo_mov(c, 'fiado', 35000, 6, 'Refrescos para la fiesta', true);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -15, 0, 50000);

    -- 5. Tres periodos pagados a tiempo: sugerir subir de nivel.
    c := public.demo_cliente(t.id, 2, 'Lupita Martínez', '+525512340005');
    perform public.demo_mov(c, 'fiado', 40000, 52, 'Despensa', true);
    perform public.demo_mov(c, 'abono', 40000, 37);
    perform public.demo_mov(c, 'fiado', 30000, 34, 'Despensa', true);
    perform public.demo_mov(c, 'abono', 30000, 22);
    perform public.demo_mov(c, 'fiado', 45000, 19, 'Despensa y limpieza', true);
    perform public.demo_mov(c, 'abono', 45000, 7);
    perform public.demo_mov(c, 'fiado', 20000, 3, 'Fruta y verdura', true);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -50, -35, 40000, -37);
    perform public.demo_periodo(c, -35, -20, 30000, -22);
    perform public.demo_periodo(c, -20, -5, 45000, -7);
    perform public.demo_periodo(c, -5, 10, 0, -5);

    -- 6. Cliente fiel con un ajuste.
    c := public.demo_cliente(t.id, 4, 'Carlos Gómez', '+525512340006');
    perform public.demo_mov(c, 'fiado', 80000, 10, 'Despensa del mes', true);
    perform public.demo_mov(c, 'fiado', 60000, 5, 'Garrafones y gas', true);
    perform public.demo_mov(c, 'ajuste', 5000, 5, 'Se anotó doble un garrafón', true);
    perform public.demo_mov(c, 'fiado', 25000, 1, 'Pidió para su suegra', false);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -11, 4, 0);

    -- 7. Saldo a favor: pagó un cobro expirado de más.
    c := public.demo_cliente(t.id, 3, 'Ana Torres', '+525512340007');
    perform public.demo_mov(c, 'fiado', 30000, 14, 'Despensa', true);
    perform public.demo_mov(c, 'abono', 30000, 6);
    perform public.demo_mov(c, 'abono', 5000, 6);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -14, 1, 30000, -6);

    -- 8. Paga cada semana.
    c := public.demo_cliente(t.id, 4, 'Luis Sánchez', '+525512340008', 'semanal');
    perform public.demo_mov(c, 'fiado', 70000, 9, 'Cervezas y botanas', true);
    perform public.demo_mov(c, 'abono', 30000, 5);
    perform public.demo_mov(c, 'fiado', 12000, 2, 'Pan dulce', true);
    delete from public.periodos where cliente_id = c;
    perform public.demo_periodo(c, -3, 4, 40000);
  end loop;
end
$$;

-- RPC del botón "Restablecer demo".
create or replace function public.reset_demo()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_demo boolean;
begin
  select es_demo into v_demo from public.tiendas where user_id = auth.uid();
  if not coalesce(v_demo, false) then
    raise exception using errcode = 'P0001', message = 'Solo la tienda demo se puede restablecer.';
  end if;
  perform public.reset_demo_interno();
end
$$;
