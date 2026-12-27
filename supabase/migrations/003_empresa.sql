-- App de cotizaciones EGR · migración 3 (se ejecuta una vez, después de 002)
-- Datos del membrete. Viven aquí y no en el código, porque el repositorio es público.

begin;

create table public.empresa (
  id integer primary key default 1 check (id = 1),
  datos jsonb not null,          -- nombre, giro, dirección, teléfonos, correos, NIT
  actualizado_en timestamptz not null default now()
);

alter table public.empresa enable row level security;
revoke all on public.empresa from anon, authenticated;
grant select, update on public.empresa to authenticated;
grant all on public.empresa to service_role;

create policy leer on public.empresa for select to authenticated using ((select privado.es_activo()));
create policy cambiar on public.empresa for update to authenticated
  using ((select privado.es_gerencia())) with check ((select privado.es_gerencia()));

create trigger zz_historial after insert or update or delete on public.empresa
  for each row execute function privado.registrar('todos');

commit;
