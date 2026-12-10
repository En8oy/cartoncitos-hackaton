-- Realtime y tareas programadas.

-- Realtime: el tendero escucha movimientos y cobros (postgres_changes).
alter table public.movimientos replica identity full;
alter table public.cobros replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'movimientos') then
    alter publication supabase_realtime add table public.movimientos;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cobros') then
    alter publication supabase_realtime add table public.cobros;
  end if;
end
$$;

-- pg_cron (en el proyecto remoto puede requerir habilitarse en Database > Extensions).
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'recordatorios-diarios') then
    perform cron.unschedule('recordatorios-diarios');
  end if;
  if exists (select 1 from cron.job where jobname = 'reset-demo') then
    perform cron.unschedule('reset-demo');
  end if;

  -- 06:05 UTC = 00:05 en la Ciudad de México (sin horario de verano).
  perform cron.schedule('recordatorios-diarios', '5 6 * * *', 'select public.recordatorios_diarios()');
  perform cron.schedule('reset-demo', '0 * * * *', 'select public.reset_demo_interno()');
end
$$;
