-- Latidos: mantienen despierto el proyecto de Supabase (plan gratuito se pausa tras
-- ~7 días sin actividad). Un GitHub Action (.github/workflows/latido.yml) llama a
-- public.latido() una vez al día con la llave publicable y deja un registro aquí.

create table public.latidos (
  id bigint generated always as identity primary key,
  creado_at timestamptz not null default now(),
  origen text not null default 'desconocido' check (length(origen) between 1 and 40)
);

alter table public.latidos enable row level security;
revoke all on public.latidos from public, anon, authenticated;
grant all on public.latidos to service_role;

-- Inserta un latido (máximo uno cada 10 minutos, para que la llave pública no
-- sirva para llenar la tabla), borra los de más de 90 días y devuelve el último.
create or replace function public.latido(p_origen text default 'github-actions')
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ultimo timestamptz;
  v_nuevo boolean := false;
begin
  select max(creado_at) into v_ultimo from public.latidos;
  if v_ultimo is null or v_ultimo < now() - interval '10 minutes' then
    insert into public.latidos (origen)
    values (left(coalesce(nullif(trim(p_origen), ''), 'desconocido'), 40))
    returning creado_at into v_ultimo;
    v_nuevo := true;
  end if;
  delete from public.latidos where creado_at < now() - interval '90 days';
  return json_build_object(
    'ok', true,
    'nuevo', v_nuevo,
    'ultimo', v_ultimo,
    'total', (select count(*)::int from public.latidos)
  );
end;
$$;

revoke all on function public.latido(text) from public;
grant execute on function public.latido(text) to anon, authenticated, service_role;
