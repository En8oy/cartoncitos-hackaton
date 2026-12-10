-- Cada tienda recibe sus cobros CoDi directo en su cuenta. La CLABE se registra en Pey
-- (POST /bank-account) y Banxico la activa en hasta 5 días hábiles; aquí NO se guarda
-- completa: solo los últimos 4 dígitos y el id de Pey. Sin cuenta activa, los cobros van a
-- la cuenta ligada a la API key (la de pruebas). Solo escribe el servidor (cuenta-cobro y
-- webhook-pey).
create table public.cuentas_cobro (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  pey_id text unique,
  titular text not null check (length(trim(titular)) between 1 and 255),
  entidad text not null check (entidad in ('PERSON', 'BUSINESS')),
  clabe_ultimos4 text not null check (clabe_ultimos4 ~ '^[0-9]{4}$'),
  banco text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'procesando', 'activa', 'error')),
  error text,
  created_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  check (estado <> 'activa' or pey_id is not null)
);
create index cuentas_cobro_tienda_idx on public.cuentas_cobro (tienda_id, created_at desc);
-- Un registro en trámite a la vez por tienda (dos clics no registran dos cuentas).
create unique index cuentas_cobro_en_tramite on public.cuentas_cobro (tienda_id)
  where estado in ('pendiente', 'procesando');

alter table public.cuentas_cobro enable row level security;
create policy "tendero ve sus cuentas de cobro" on public.cuentas_cobro
  for select to authenticated
  using (tienda_id in (select t.id from public.tiendas t where t.user_id = (select auth.uid())));
revoke all on public.cuentas_cobro from anon, authenticated;
grant select on public.cuentas_cobro to authenticated;
grant all on public.cuentas_cobro to service_role;

-- A qué cuenta llegó cada cobro. null = cuenta de pruebas.
alter table public.cobros
  add column cuenta_cobro_id uuid references public.cuentas_cobro(id) on delete set null;
