-- Por dónde salió cada mensaje: WhatsApp (OpenWA) o SMS (httpSMS, respaldo).
alter table public.recordatorios drop constraint recordatorios_canal_check;
alter table public.recordatorios
  add constraint recordatorios_canal_check check (canal in ('sms', 'whatsapp'));

alter table public.recibos
  add column canal text not null default 'sms' check (canal in ('sms', 'whatsapp'));
alter table public.verificaciones_telefono
  add column canal text not null default 'sms' check (canal in ('sms', 'whatsapp'));
