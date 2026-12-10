-- Extensiones y utilidades de fecha.
create extension if not exists pgcrypto with schema extensions;

-- "Hoy" en la Ciudad de México.
create or replace function public.hoy_mx()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Mexico_City')::date
$$;

-- Duración de un periodo de pago.
create or replace function public.periodo_intervalo(p_frecuencia text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_frecuencia
    when 'semanal' then interval '7 days'
    when 'quincenal' then interval '15 days'
    when 'mensual' then interval '1 month'  -- 31 -> último día del mes
  end
$$;

create or replace function public.siguiente_fecha(p_fecha date, p_frecuencia text)
returns date
language sql
immutable
set search_path = ''
as $$
  select (p_fecha + public.periodo_intervalo(p_frecuencia))::date
$$;

-- Token público: 128 bits en base64url sin '='.
create or replace function public.nuevo_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=')
$$;
