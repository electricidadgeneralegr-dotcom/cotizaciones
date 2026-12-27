-- App de cotizaciones EGR · migración 2 (se ejecuta una vez, después de 001_base.sql)
-- Guarda un borrador completo (datos + partidas) en un solo paso, para que una
-- conexión que se corta no deje la cotización a medias.

begin;

alter table public.versiones add column ultima_op uuid;

-- El recálculo interno del total no cuenta como un cambio hecho por una persona.
create or replace function privado.revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.creado_por := old.creado_por;
  new.creado_en := old.creado_en;
  new.rev := case when pg_trigger_depth() > 1 then old.rev else old.rev + 1 end;
  new.actualizado_en := now();
  return new;
end $$;

-- p_rev es la revisión que la persona tenía a la vista. Si ya cambió, responde
-- 409 y la app conserva las dos copias. p_op permite reintentar sin duplicar.
create function public.guardar_version(
  p_id uuid, p_cotizacion uuid, p_rev integer, p_op uuid,
  p_datos jsonb, p_partidas jsonb, p_enviar boolean default false
) returns setof public.versiones
language plpgsql security invoker set search_path = '' as $$
declare v public.versiones; d public.versiones;
begin
  select * into v from public.versiones where id = p_id for update;
  if not found then
    insert into public.versiones (id, cotizacion_id, numero) values (p_id, p_cotizacion, 0);
    select * into v from public.versiones where id = p_id;
  elsif v.ultima_op = p_op then
    return query select * from public.versiones where id = p_id;
    return;
  elsif v.rev is distinct from p_rev then
    raise sqlstate 'PT409' using message = 'Otra persona cambió esta cotización.';
  end if;

  d := jsonb_populate_record(v, p_datos);
  update public.versiones set
    contenido = d.contenido, calculo_solar = d.calculo_solar,
    lista_precios_id = d.lista_precios_id, materiales_incluidos = d.materiales_incluidos,
    iva = d.iva, forma_pago = d.forma_pago, plazo_entrega = d.plazo_entrega,
    validez_dias = d.validez_dias, firma_id = d.firma_id
  where id = p_id;

  delete from public.partidas where version_id = p_id
    and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_partidas) x);
  insert into public.partidas (id, version_id, orden, descripcion, detalle, cantidad, unidad, precio_unitario)
    select r.id, p_id, r.orden, r.descripcion, r.detalle, r.cantidad, r.unidad, r.precio_unitario
    from jsonb_to_recordset(p_partidas) as r (id uuid, orden integer, descripcion text, detalle text,
      cantidad numeric, unidad text, precio_unitario numeric)
  on conflict (id) do update set orden = excluded.orden, descripcion = excluded.descripcion,
    detalle = excluded.detalle, cantidad = excluded.cantidad, unidad = excluded.unidad,
    precio_unitario = excluded.precio_unitario
    where partidas.version_id = p_id;

  -- Los costos solo vienen cuando guarda gerencia; un técnico no los toca ni los ve.
  if privado.es_gerencia() then
    delete from public.costos_partida c using jsonb_array_elements(p_partidas) x
      where c.partida_id = (x ->> 'id')::uuid and x ? 'costo_unitario'
        and x ->> 'costo_unitario' is null;
    insert into public.costos_partida (partida_id, costo_unitario, margen)
      select r.id, r.costo_unitario, r.margen
      from jsonb_to_recordset(p_partidas) as r (id uuid, costo_unitario numeric, margen numeric)
      where r.costo_unitario is not null
    on conflict (partida_id) do update
      set costo_unitario = excluded.costo_unitario, margen = excluded.margen;
  end if;

  update public.versiones set ultima_op = p_op,
    estado = case when p_enviar then 'en_revision' else estado end
  where id = p_id;
  return query select * from public.versiones where id = p_id;
end $$;

revoke execute on function public.guardar_version(uuid, uuid, integer, uuid, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.guardar_version(uuid, uuid, integer, uuid, jsonb, jsonb, boolean) to authenticated;

commit;
