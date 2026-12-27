-- App de cotizaciones EGR · migración 4 (se ejecuta una vez, después de 003)
-- Guarda un borrador de informe completo (datos + hallazgos) en un solo paso.
-- El pie, el grupo y el orden de las fotos van en `contenido.fotos`; `archivos`
-- solo registra qué foto se subió y dónde está.

begin;

alter table public.informes add column ultima_op uuid;
alter table public.hallazgos add column equipo text;

-- p_rev y p_op funcionan igual que en guardar_version.
create function public.guardar_informe(
  p_id uuid, p_proyecto uuid, p_rev integer, p_op uuid, p_datos jsonb, p_hallazgos jsonb
) returns setof public.informes
language plpgsql security invoker set search_path = '' as $$
declare v public.informes; d public.informes;
begin
  select * into v from public.informes where id = p_id for update;
  if not found then
    insert into public.informes (id, proyecto_id, numero, titulo)
      values (p_id, p_proyecto, 0, coalesce(p_datos ->> 'titulo', 'Informe técnico'));
    select * into v from public.informes where id = p_id;
  elsif v.ultima_op = p_op then
    return query select * from public.informes where id = p_id;
    return;
  elsif v.rev is distinct from p_rev then
    raise sqlstate 'PT409' using message = 'Otra persona cambió este informe.';
  end if;

  d := jsonb_populate_record(v, p_datos);
  update public.informes set titulo = d.titulo, fecha_inicio = d.fecha_inicio, fecha_fin = d.fecha_fin,
    contenido = d.contenido, firma_id = d.firma_id, ultima_op = p_op
  where id = p_id;

  delete from public.hallazgos where informe_id = p_id
    and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_hallazgos) x);
  -- El enlace a la cotización de un hallazgo se guarda aparte y aquí no se toca.
  insert into public.hallazgos (id, informe_id, orden, equipo, descripcion, accion, prioridad)
    select r.id, p_id, r.orden, r.equipo, r.descripcion, r.accion, r.prioridad
    from jsonb_to_recordset(p_hallazgos) as r (id uuid, orden integer, equipo text, descripcion text,
      accion text, prioridad text)
  on conflict (id) do update set orden = excluded.orden, equipo = excluded.equipo,
    descripcion = excluded.descripcion, accion = excluded.accion, prioridad = excluded.prioridad
    where hallazgos.informe_id = p_id;

  return query select * from public.informes where id = p_id;
end $$;

revoke execute on function public.guardar_informe(uuid, uuid, integer, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.guardar_informe(uuid, uuid, integer, uuid, jsonb, jsonb) to authenticated;

commit;
