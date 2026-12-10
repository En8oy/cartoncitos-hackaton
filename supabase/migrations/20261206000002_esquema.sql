-- Esquema: 7 tablas (ver docs/contratos.md §1).

create table public.tiendas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users on delete cascade,
  nombre text not null,
  telefono text,
  direccion text,
  place_id text unique,
  origen text not null default 'manual' check (origen in ('maps', 'manual')),
  es_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.niveles (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas on delete cascade,
  nombre text not null,
  limite_centavos int not null check (limite_centavos > 0),
  orden int not null,
  unique (tienda_id, orden)
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas on delete cascade,
  nivel_id uuid not null references public.niveles on delete restrict,
  nombre text not null,
  telefono text not null check (telefono ~ '^\+[1-9][0-9]{7,14}$'),
  token_publico text not null unique
    default rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '='),
  frecuencia_pago text not null default 'quincenal'
    check (frecuencia_pago in ('semanal', 'quincenal', 'mensual')),
  proxima_fecha_pago date not null,  -- la fija el trigger de alta
  activo boolean not null default true,
  wallet_object_id text,
  created_at timestamptz not null default now(),
  unique (tienda_id, telefono)
);
create index clientes_tienda_idx on public.clientes (tienda_id);
create index clientes_nivel_idx on public.clientes (nivel_id);

create table public.periodos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes on delete cascade,
  inicio date not null,
  fecha_limite date not null,
  monto_esperado_centavos int not null default 0 check (monto_esperado_centavos >= 0),
  pagado_at timestamptz,
  created_at timestamptz not null default now()
);
create index periodos_cliente_idx on public.periodos (cliente_id, fecha_limite);

create table public.cobros (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas on delete cascade,
  cliente_id uuid not null references public.clientes on delete cascade,
  monto_centavos int not null check (monto_centavos > 0),
  monto_pagado_centavos int,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'pagado', 'expirado')),
  pey_id text unique,
  qr_contenido text,
  qr_imagen_url text,
  link text,
  origen text not null check (origen in ('tienda', 'cliente')),
  created_at timestamptz not null default now(),
  expira_at timestamptz,
  pagado_at timestamptz
);
create index cobros_cliente_idx on public.cobros (cliente_id, created_at desc);
create index cobros_tienda_idx on public.cobros (tienda_id);

create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes on delete cascade,
  tipo text not null check (tipo in ('fiado', 'abono', 'ajuste')),
  monto_centavos int not null check (monto_centavos > 0),
  nota text,
  nota_visible boolean not null default false,
  cobro_id uuid unique references public.cobros,
  created_at timestamptz not null default now(),
  check ((tipo = 'abono') = (cobro_id is not null)),
  check (tipo <> 'ajuste' or length(trim(coalesce(nota, ''))) > 0)
);
create index movimientos_cliente_idx on public.movimientos (cliente_id, created_at desc);

create table public.eventos_pey (
  id uuid primary key default gen_random_uuid(),
  pey_id text,
  tipo text,
  payload jsonb not null,
  recibido_at timestamptz not null default now(),
  procesado boolean not null default false
);
create index eventos_pey_pey_id_idx on public.eventos_pey (pey_id);
