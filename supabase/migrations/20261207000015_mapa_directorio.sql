-- Mapa de tiendas y directorio DENUE (contrato § 10).
-- El directorio (INEGI DENUE, clase 461110) son misceláneas *identificadas*, no tiendas
-- registradas: vive en su propia tabla, solo la escribe service_role y nunca se cuenta
-- como usuaria de Cartoncito. Teléfono, correo y sitio del DENUE no salen por ninguna RPC pública.

---------------------------------------------------------------- tiendas: ubicación
-- Varias tiendas pueden compartir dirección de Google (plaza, edificio, calle):
-- place_id deja de ser único.
alter table public.tiendas drop constraint if exists tiendas_place_id_key;
create index if not exists tiendas_place_id_idx on public.tiendas (place_id);

alter table public.tiendas
  add column lat double precision,
  add column lng double precision,
  add column mostrar_en_mapa boolean not null default false,
  add constraint tiendas_lat_rango check (lat is null or lat between -90 and 90),
  add constraint tiendas_lng_rango check (lng is null or lng between -180 and 180),
  add constraint tiendas_coordenadas_juntas check ((lat is null) = (lng is null));

create index tiendas_mapa_idx on public.tiendas (lat, lng)
  where mostrar_en_mapa and not es_demo and lat is not null;

---------------------------------------------------------------- directorio_tiendas
create table public.directorio_tiendas (
  id uuid primary key default gen_random_uuid(),
  fuente text not null default 'denue' check (fuente in ('denue')),
  denue_id text not null unique,
  clee text,
  nombre text not null,
  razon_social text,
  clase_actividad text,
  clase_id text,
  estrato text,
  direccion text,
  colonia text,
  cp text,
  ubicacion text,
  entidad text,
  municipio text,
  region text not null check (region in ('parras', 'cdmx')),
  -- Privados: solo service_role.
  telefono text,
  correo text,
  sitio text,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  fecha_alta_denue text,
  tienda_id uuid references public.tiendas(id) on delete set null,
  importado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now()
);
create index directorio_tiendas_lat_lng_idx on public.directorio_tiendas (lat, lng);
create index directorio_tiendas_region_idx on public.directorio_tiendas (region);
-- Una tienda se liga a lo más a una ficha del directorio.
create unique index directorio_tiendas_tienda_idx on public.directorio_tiendas (tienda_id)
  where tienda_id is not null;

alter table public.directorio_tiendas enable row level security;
-- Sin políticas: el front solo lo ve por las RPC de abajo.
revoke all on public.directorio_tiendas from public, anon, authenticated;
grant all on public.directorio_tiendas to service_role;

---------------------------------------------------------------- mapa_resumen
-- Contadores de la página pública /mapa. "registradas" excluye la tienda demo.
create or replace function public.mapa_resumen()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'registradas', (select count(*)::int from public.tiendas where not es_demo),
    'en_mapa', (select count(*)::int from public.tiendas
                where not es_demo and mostrar_en_mapa and lat is not null and lng is not null),
    'directorio', (
      select coalesce(json_agg(json_build_object('region', r.region, 'total', r.total, 'vinculadas', r.vinculadas)
                               order by r.orden), '[]'::json)
      from (
        select v.region, v.orden,
               count(d.id)::int as total,
               count(d.tienda_id)::int as vinculadas
        from (values ('parras', 1), ('cdmx', 2)) as v(region, orden)
        left join public.directorio_tiendas d on d.region = v.region
        group by v.region, v.orden
      ) r
    ),
    'fuente', 'INEGI, DENUE'
  );
$$;

---------------------------------------------------------------- mapa_puntos
-- Puntos dentro del rectángulo. Primero las tiendas de Cartoncito que aceptaron salir en
-- el mapa (nunca la demo); después las misceláneas del directorio aún no vinculadas,
-- hasta p_limite (tope 2000). Sin teléfono, correo ni sitio.
create or replace function public.mapa_puntos(
  p_min_lat double precision,
  p_min_lng double precision,
  p_max_lat double precision,
  p_max_lng double precision,
  p_limite int default 800
)
returns table (tipo text, id uuid, nombre text, lat double precision, lng double precision, direccion text)
language sql
stable
security definer
set search_path = public
as $$
  (
    select 'cartoncito'::text, t.id, t.nombre, t.lat, t.lng, t.direccion
    from public.tiendas t
    where t.mostrar_en_mapa and not t.es_demo
      and t.lat between p_min_lat and p_max_lat
      and t.lng between p_min_lng and p_max_lng
    order by t.created_at
  )
  union all
  (
    select 'directorio'::text, d.id, d.nombre, d.lat, d.lng, d.direccion
    from public.directorio_tiendas d
    where d.tienda_id is null
      and d.lat between p_min_lat and p_max_lat
      and d.lng between p_min_lng and p_max_lng
    -- id aleatorio: con el tope, el muestreo queda repartido por todo el rectángulo.
    order by d.id
    limit least(greatest(coalesce(p_limite, 800), 0), 2000)
  );
$$;

---------------------------------------------------------------- directorio_ficha
-- Para precargar el registro desde una invitación (/registro?directorio=<id>).
create or replace function public.directorio_ficha(p_id uuid)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'id', d.id, 'nombre', d.nombre, 'direccion', d.direccion,
    'lat', d.lat, 'lng', d.lng, 'region', d.region,
    'vinculada', d.tienda_id is not null
  )
  from public.directorio_tiendas d
  where d.id = p_id;
$$;

---------------------------------------------------------------- vincular_directorio
-- Liga la miscelánea a la tienda del usuario y copia ubicación y dirección si faltaban.
-- Si la tienda ya estaba ligada a otra ficha, la suelta (se puede corregir la elección).
create or replace function public.vincular_directorio(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tienda uuid;
  v_dir public.directorio_tiendas%rowtype;
begin
  select id into v_tienda from public.tiendas where user_id = auth.uid();
  if v_tienda is null then
    raise exception using errcode = 'P0001', message = 'Primero registra tu tienda.';
  end if;

  select * into v_dir from public.directorio_tiendas where id = p_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No encontrado';
  end if;
  if v_dir.tienda_id = v_tienda then
    return;
  end if;
  if v_dir.tienda_id is not null then
    raise exception using errcode = 'P0001', message = 'Esta tienda ya está activada en Cartoncitos.';
  end if;

  update public.directorio_tiendas set tienda_id = null, actualizado_at = now()
  where tienda_id = v_tienda;
  update public.directorio_tiendas set tienda_id = v_tienda, actualizado_at = now()
  where id = p_id;

  update public.tiendas t set
    lat = case when t.lat is null then v_dir.lat else t.lat end,
    lng = case when t.lat is null then v_dir.lng else t.lng end,
    direccion = case when nullif(trim(t.direccion), '') is null then v_dir.direccion else t.direccion end
  where t.id = v_tienda;
end
$$;

---------------------------------------------------------------- permisos
revoke all on function public.mapa_resumen() from public;
revoke all on function public.mapa_puntos(double precision, double precision, double precision, double precision, int) from public;
revoke all on function public.directorio_ficha(uuid) from public;
grant execute on function public.mapa_resumen() to anon, authenticated, service_role;
grant execute on function public.mapa_puntos(double precision, double precision, double precision, double precision, int)
  to anon, authenticated, service_role;
grant execute on function public.directorio_ficha(uuid) to anon, authenticated, service_role;

revoke all on function public.vincular_directorio(uuid) from public, anon;
grant execute on function public.vincular_directorio(uuid) to authenticated, service_role;
