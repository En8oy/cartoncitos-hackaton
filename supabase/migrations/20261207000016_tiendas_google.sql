-- Tiendas encontradas en Google Maps (Places API) para invitarlas a reclamar su negocio.
--
-- Términos de Google Maps Platform: el contenido de Places (nombre, dirección,
-- coordenadas, teléfono, etc.) no se guarda; se consulta en vivo y se muestra sobre
-- el mapa de Google. Lo único que se puede guardar sin límite es el place_id, y eso
-- es todo lo que vive aquí: el id, la región donde apareció y quién lo reclamó.
-- Google recomienda refrescar ids con más de 12 meses (vista_at).

create table public.tiendas_google (
  place_id text primary key check (length(place_id) between 10 and 300),
  region text not null check (region in ('parras', 'cdmx', 'otra')),
  tienda_id uuid unique references public.tiendas(id) on delete set null,
  encontrada_at timestamptz not null default now(),
  vista_at timestamptz not null default now(),
  reclamada_at timestamptz
);

create index tiendas_google_region_idx on public.tiendas_google (region);

alter table public.tiendas_google enable row level security;
revoke all on public.tiendas_google from public, anon, authenticated;
grant all on public.tiendas_google to service_role;

---------------------------------------------------------------- mapa_resumen
-- Igual que en la migración 15, más el conteo de Google por región.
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
    'google', (
      select coalesce(json_agg(json_build_object('region', r.region, 'total', r.total, 'reclamadas', r.reclamadas)
                               order by r.orden), '[]'::json)
      from (
        select v.region, v.orden,
               count(g.place_id)::int as total,
               count(g.tienda_id)::int as reclamadas
        from (values ('parras', 1), ('cdmx', 2)) as v(region, orden)
        left join public.tiendas_google g on g.region = v.region
        group by v.region, v.orden
      ) r
    ),
    'fuente', 'INEGI, DENUE'
  );
$$;

---------------------------------------------------------------- google_reclamadas
-- De una lista de place_id (los que el mapa encontró en vivo), cuáles ya reclamó
-- alguna tienda de Cartoncito. Solo regresa ids: nada de la tienda.
create or replace function public.google_reclamadas(p_ids text[])
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select g.place_id
  from public.tiendas_google g
  where g.tienda_id is not null
    and g.place_id = any (p_ids[1:200]);
$$;

---------------------------------------------------------------- reclamar_google
-- El dueño dice "esta es mi tienda". Un negocio de Google solo puede tenerlo una
-- tienda; si la tienda ya había reclamado otro, se suelta (se puede corregir).
create or replace function public.reclamar_google(p_place_id text, p_region text default 'otra')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tienda uuid;
  v_dueno uuid;
  v_region text := case when p_region in ('parras', 'cdmx') then p_region else 'otra' end;
begin
  select id into v_tienda from public.tiendas where user_id = auth.uid();
  if v_tienda is null then
    raise exception using errcode = 'P0001', message = 'Primero registra tu tienda.';
  end if;
  if p_place_id is null or length(p_place_id) not between 10 and 300 then
    raise exception using errcode = '22023', message = 'Ese negocio de Google Maps no es válido.';
  end if;

  select tienda_id into v_dueno from public.tiendas_google where place_id = p_place_id for update;
  if v_dueno = v_tienda then
    return;
  end if;
  if v_dueno is not null then
    raise exception using errcode = 'P0001', message = 'Esta tienda ya fue reclamada en Cartoncitos.';
  end if;

  update public.tiendas_google set tienda_id = null, reclamada_at = null
  where tienda_id = v_tienda;

  insert into public.tiendas_google (place_id, region, tienda_id, reclamada_at)
  values (p_place_id, v_region, v_tienda, now())
  on conflict (place_id) do update
    set tienda_id = excluded.tienda_id, reclamada_at = excluded.reclamada_at, vista_at = now();
end
$$;

---------------------------------------------------------------- permisos
revoke all on function public.mapa_resumen() from public;
grant execute on function public.mapa_resumen() to anon, authenticated, service_role;

revoke all on function public.google_reclamadas(text[]) from public;
grant execute on function public.google_reclamadas(text[]) to anon, authenticated, service_role;

revoke all on function public.reclamar_google(text, text) from public, anon;
grant execute on function public.reclamar_google(text, text) to authenticated, service_role;
