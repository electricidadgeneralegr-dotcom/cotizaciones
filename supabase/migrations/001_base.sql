-- App de cotizaciones EGR · base de datos versión 1
-- Se ejecuta una sola vez en un proyecto nuevo de Supabase (SQL Editor).
-- Este archivo es público: no debe llevar precios, márgenes ni datos de clientes.

begin;

create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated, service_role;

-- ============ 1. TABLAS ============

create table public.usuarios (
  id uuid primary key references auth.users (id),
  nombre text not null,
  correo text not null,
  nivel text not null default 'tecnico' check (nivel in ('tecnico', 'gerencia')),
  activo boolean not null default false,
  telefono text,
  cargo text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  nit text,
  contacto text,
  telefono text,
  correo text,
  direccion text,
  notas text,
  rev integer not null default 1,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.proyectos (
  id uuid primary key default gen_random_uuid(),
  anio integer not null,
  consecutivo integer not null check (consecutivo between 1 and 999),
  codigo text generated always as
    ('EGR-' || anio::text || '-' || lpad(consecutivo::text, 3, '0')) stored,
  cliente_id uuid not null references public.clientes (id),
  nombre text not null check (btrim(nombre) <> ''),
  descripcion text,
  lugar text,
  contacto text,
  responsable_id uuid references public.usuarios (id),
  carpeta_drive text,
  notas text,
  rev integer not null default 1,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (anio, consecutivo)
);

create table public.cotizaciones (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.proyectos (id),
  sufijo text check (sufijo ~ '^[A-Z]$'),
  titulo text not null check (btrim(titulo) <> ''),
  tipo text not null default 'general' check (tipo in ('general', 'solar')),
  estado text not null default 'Por cotizar' check (estado in
    ('Por cotizar', 'Cotizado', 'Enviado', 'Aprobado', 'Rechazado',
     'En ejecución', 'Finalizado', 'Histórico')),
  fecha_cotizacion date,
  fecha_envio date,
  fecha_respuesta date,
  motivo_rechazo text,
  fecha_inicio date,
  fecha_fin date,
  notas text,
  rev integer not null default 1,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique nulls not distinct (proyecto_id, sufijo)
);

create table public.listas_precios (
  id uuid primary key default gen_random_uuid(),
  vigente_desde timestamptz not null default now(),
  precios jsonb not null,      -- clave → precio de venta en Q
  parametros jsonb not null,   -- tarifas, factores y porcentajes que no revelan costos
  publicado_por uuid references public.usuarios (id)
);

create table public.versiones (
  id uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references public.cotizaciones (id),
  numero integer not null,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'en_revision', 'devuelta', 'aprobada')),
  contenido jsonb not null default '{}',   -- introducción, alcance, observaciones
  calculo_solar jsonb,                     -- entradas y resultado de la calculadora
  lista_precios_id uuid references public.listas_precios (id),
  materiales_incluidos boolean not null default false,
  iva text not null default 'no_aplica' check (iva in ('incluido', 'se_suma', 'no_aplica')),
  forma_pago text,
  plazo_entrega text,
  validez_dias integer not null default 15 check (validez_dias > 0),
  firma_id uuid references public.usuarios (id),
  total numeric(14, 2) not null default 0,
  comentario_revision text,
  aprobado_por uuid references public.usuarios (id),
  aprobado_en timestamptz,
  rev integer not null default 1,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (cotizacion_id, numero),
  -- Los técnicos leen esta tabla: el cálculo no puede traer costos ni margen.
  constraint calculo_sin_costos check (calculo_solar is null or not (
    jsonb_path_exists(calculo_solar, '$.**.costo') or
    jsonb_path_exists(calculo_solar, '$.**.margen')))
);

create table public.partidas (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.versiones (id),
  orden integer not null default 0,
  descripcion text not null,
  detalle text,
  cantidad numeric(14, 4) not null default 1 check (cantidad >= 0),
  unidad text,
  precio_unitario numeric(14, 4) not null default 0 check (precio_unitario >= 0)
);

create table public.cotizaciones_proveedor (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.proyectos (id),
  proveedor text not null,
  fecha date,
  vigencia date,
  precios_con_iva boolean not null,
  ruta_archivo text,
  notas text,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now()
);

create table public.partidas_proveedor (
  id uuid primary key default gen_random_uuid(),
  cotizacion_proveedor_id uuid not null
    references public.cotizaciones_proveedor (id) on delete cascade,
  descripcion text not null,
  cantidad numeric(14, 4) not null default 1 check (cantidad >= 0),
  unidad text,
  precio_sin_iva numeric(14, 4) not null check (precio_sin_iva >= 0)
);

create table public.costos_partida (
  partida_id uuid primary key references public.partidas (id) on delete cascade,
  costo_unitario numeric(14, 4) not null check (costo_unitario >= 0),
  margen numeric(7, 3),
  partida_proveedor_id uuid references public.partidas_proveedor (id) on delete set null
);

create table public.informes (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.proyectos (id),
  numero integer not null,
  titulo text not null,
  estado text not null default 'borrador' check (estado in ('borrador', 'final')),
  fecha_inicio date,
  fecha_fin date,
  contenido jsonb not null default '{}',   -- objetivo, actividades, mediciones, conclusión
  firma_id uuid references public.usuarios (id),
  fecha_entrega date,
  rev integer not null default 1,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, numero)
);

create table public.hallazgos (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes (id),
  orden integer not null default 0,
  descripcion text not null,
  accion text,
  prioridad text check (prioridad in ('alta', 'media', 'baja')),
  cotizacion_id uuid references public.cotizaciones (id)
);

create table public.archivos (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.proyectos (id),
  informe_id uuid references public.informes (id),
  version_id uuid references public.versiones (id),
  tipo text not null check (tipo in ('foto', 'pdf', 'word', 'otro')),
  ruta text not null unique,
  pie text,
  orden integer not null default 0,
  bytes bigint check (bytes >= 0),
  solo_gerencia boolean not null default false,
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now()
);

create table public.equipos (
  id uuid primary key default gen_random_uuid(),
  clave text not null unique,    -- la misma clave que usan las listas de precios
  clase text not null check (clase in ('modulo', 'inversor', 'bateria', 'otro')),
  marca text not null,
  serie text,
  modelo text not null,
  ficha jsonb not null default '{}',
  enlace_ficha text,
  activo boolean not null default true,
  actualizado_en timestamptz not null default now()
);

create table public.listas_costos (
  id uuid primary key default gen_random_uuid(),
  costos jsonb not null,         -- clave → costo en Q
  margen numeric(7, 3) not null check (margen >= 0),
  parametros jsonb not null default '{}',
  lista_precios_id uuid references public.listas_precios (id),
  creado_por uuid references public.usuarios (id),
  creado_en timestamptz not null default now()
);

create table public.historial (
  id bigint generated always as identity primary key,
  fecha timestamptz not null default now(),
  usuario_id uuid,
  tabla text not null,
  registro_id text not null,
  accion text not null,
  campos text[],                 -- solo nombres; nunca montos
  estado_antes text,
  estado_despues text,
  solo_gerencia boolean not null default false
);

create index on public.proyectos (cliente_id);
create index on public.proyectos (responsable_id);
create index on public.cotizaciones (estado);
create index on public.partidas (version_id);
create index on public.cotizaciones_proveedor (proyecto_id);
create index on public.partidas_proveedor (cotizacion_proveedor_id);
create index on public.hallazgos (informe_id);
create index on public.hallazgos (cotizacion_id);
create index on public.archivos (proyecto_id);
create index on public.archivos (informe_id);
create index on public.archivos (version_id);
create index on public.historial (tabla, registro_id);

-- ============ 2. QUIÉN ES EL USUARIO ============

create function privado.es_activo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.usuarios u
                 where u.id = (select auth.uid()) and u.activo)
$$;

create function privado.es_gerencia() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.usuarios u
                 where u.id = (select auth.uid()) and u.activo and u.nivel = 'gerencia')
$$;

-- Verdadero para el SQL Editor y la clave secreta (importaciones, invitaciones).
create function privado.es_servidor() returns boolean
language sql stable set search_path = '' as $$
  select (select auth.uid()) is null
$$;

-- Toda cuenta nueva entra como técnico inactivo; la invitación la activa.
create function privado.usuario_nuevo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.usuarios (id, nombre, correo)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'nombre', ''), new.email), new.email);
  return new;
end $$;
create trigger usuario_nuevo after insert on auth.users
  for each row execute function privado.usuario_nuevo();

create function privado.cuidar_gerencia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.activo and old.nivel = 'gerencia' and not (new.activo and new.nivel = 'gerencia') then
    perform pg_advisory_xact_lock(hashtext('egr_gerencia'));
    if not exists (select 1 from public.usuarios
                   where id <> old.id and activo and nivel = 'gerencia') then
      raise exception 'Debe quedar al menos una persona de gerencia activa.';
    end if;
  end if;
  new.id := old.id;
  new.correo := old.correo;
  new.actualizado_en := now();
  return new;
end $$;
create trigger cuidar_gerencia before update on public.usuarios
  for each row execute function privado.cuidar_gerencia();

-- ============ 3. AUTOR, REVISIÓN Y NÚMEROS ============

create function privado.autor() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not privado.es_servidor() then new.creado_por := (select auth.uid()); end if;
  return new;
end $$;

-- La app manda la revisión que conoce; si otra persona ya cambió la fila, no la pisa.
create function privado.revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.creado_por := old.creado_por;
  new.creado_en := old.creado_en;
  new.rev := old.rev + 1;
  new.actualizado_en := now();
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['clientes','proyectos','cotizaciones','versiones','informes',
                           'cotizaciones_proveedor','archivos','listas_costos'] loop
    execute format('create trigger a_autor before insert on public.%I
      for each row execute function privado.autor()', t);
  end loop;
  foreach t in array array['clientes','proyectos','cotizaciones','versiones','informes'] loop
    execute format('create trigger z_revision before update on public.%I
      for each row execute function privado.revision()', t);
  end loop;
end $$;

create function privado.numerar_proyecto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if not privado.es_servidor() then
      new.anio := old.anio;
      new.consecutivo := old.consecutivo;
    end if;
    return new;
  end if;
  if privado.es_servidor() and new.anio is not null and new.consecutivo is not null then
    return new;
  end if;
  new.anio := extract(year from now() at time zone 'America/Guatemala');
  perform pg_advisory_xact_lock(hashtext('egr_proyectos'), new.anio);
  select coalesce(max(consecutivo), 0) + 1 into new.consecutivo
    from public.proyectos where anio = new.anio;
  return new;
end $$;
create trigger b_numerar before insert or update on public.proyectos
  for each row execute function privado.numerar_proyecto();

create function privado.preparar_cotizacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ultimo text;
begin
  if privado.es_servidor() then return new; end if;
  perform 1 from public.proyectos where id = new.proyecto_id for update;
  if exists (select 1 from public.cotizaciones where proyecto_id = new.proyecto_id) then
    select max(sufijo) into ultimo from public.cotizaciones where proyecto_id = new.proyecto_id;
    if ultimo = 'Z' then
      raise exception 'El proyecto ya usó todos los sufijos, de la A a la Z.';
    end if;
    new.sufijo := coalesce(chr(ascii(ultimo) + 1), 'A');
  else
    new.sufijo := null;
  end if;
  new.estado := 'Por cotizar';
  new.fecha_cotizacion := null;
  new.fecha_envio := null;
  new.fecha_respuesta := null;
  return new;
end $$;
create trigger b_preparar before insert on public.cotizaciones
  for each row execute function privado.preparar_cotizacion();

-- ============ 4. ESTADOS DE LA COTIZACIÓN ============

create function privado.cambiar_cotizacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hoy date := (now() at time zone 'America/Guatemala')::date;
begin
  if privado.es_servidor() then return new; end if;
  new.proyecto_id := old.proyecto_id;
  new.sufijo := old.sufijo;
  if new.estado = old.estado then return new; end if;

  if not privado.es_gerencia() then
    raise exception 'Solo gerencia cambia el estado de una cotización.';
  end if;
  if not ((old.estado, new.estado) in (
      ('Por cotizar', 'Cotizado'), ('Cotizado', 'Enviado'), ('Enviado', 'Cotizado'),
      ('Cotizado', 'Aprobado'), ('Enviado', 'Aprobado'),
      ('Cotizado', 'Rechazado'), ('Enviado', 'Rechazado'), ('Rechazado', 'Cotizado'),
      ('Aprobado', 'En ejecución'), ('En ejecución', 'Finalizado'),
      ('Finalizado', 'En ejecución'))) then
    raise exception 'No se puede pasar de «%» a «%».', old.estado, new.estado;
  end if;
  if not exists (select 1 from public.versiones
                 where cotizacion_id = new.id and estado = 'aprobada') then
    raise exception 'Primero hay que aprobar una versión de la cotización.';
  end if;

  if new.estado = 'Enviado' then
    new.fecha_envio := coalesce(new.fecha_envio, hoy);
  elsif new.estado = 'Aprobado' then
    new.fecha_respuesta := coalesce(new.fecha_respuesta, hoy);
  elsif new.estado = 'Rechazado' then
    if coalesce(btrim(new.motivo_rechazo), '') = '' then
      raise exception 'Escribe el motivo del rechazo.';
    end if;
    new.fecha_respuesta := coalesce(new.fecha_respuesta, hoy);
  elsif new.estado = 'Cotizado' then
    new.fecha_envio := null;
    new.fecha_respuesta := null;
  elsif new.estado = 'En ejecución' and old.estado = 'Aprobado' then
    new.fecha_inicio := coalesce(new.fecha_inicio, hoy);
  elsif new.estado = 'En ejecución' then
    new.fecha_fin := null;
  elsif new.estado = 'Finalizado' then
    new.fecha_fin := coalesce(new.fecha_fin, hoy);
  end if;
  return new;
end $$;
create trigger b_estado before update on public.cotizaciones
  for each row execute function privado.cambiar_cotizacion();

-- ============ 5. VERSIONES Y PARTIDAS ============

create function privado.cuidar_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if privado.es_servidor() then return new; end if;

  if tg_op = 'INSERT' then
    perform 1 from public.cotizaciones where id = new.cotizacion_id for update;
    select coalesce(max(numero), 0) + 1 into new.numero
      from public.versiones where cotizacion_id = new.cotizacion_id;
    new.estado := 'borrador';
    new.total := 0;
    new.aprobado_por := null;
    new.aprobado_en := null;
    new.comentario_revision := null;
    return new;
  end if;

  if old.estado = 'aprobada' then
    raise exception 'Una versión aprobada no se edita: crea la siguiente.';
  end if;
  new.cotizacion_id := old.cotizacion_id;
  new.numero := old.numero;
  -- Solo la suma de partidas (disparador interno) puede mover el total.
  if pg_trigger_depth() = 1 then
    new.total := privado.sumar_version(old.id, new.iva);
  end if;

  if not privado.es_gerencia() then
    if old.estado = 'en_revision' and pg_trigger_depth() = 1 then
      raise exception 'La cotización está en revisión de gerencia.';
    end if;
    if new.estado = 'aprobada' or (new.estado = 'devuelta' and old.estado <> 'devuelta') then
      raise exception 'Solo gerencia aprueba o devuelve una cotización.';
    end if;
    new.comentario_revision := old.comentario_revision;
  end if;

  if new.estado = 'aprobada' then
    if new.total <= 0 then raise exception 'La cotización no tiene monto.'; end if;
    new.aprobado_por := (select auth.uid());
    new.aprobado_en := now();
  else
    new.aprobado_por := null;
    new.aprobado_en := null;
  end if;
  return new;
end $$;

create function privado.sumar_version(p_version uuid, p_iva text) returns numeric
language sql stable security definer set search_path = '' as $$
  select round(coalesce(sum(round(cantidad * precio_unitario, 2)), 0)
               * case when p_iva = 'se_suma' then 1.12 else 1 end, 2)
  from public.partidas where version_id = p_version
$$;

create trigger b_cuidar before insert or update on public.versiones
  for each row execute function privado.cuidar_version();

create function privado.version_abierta(p_version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.versiones v where v.id = p_version
    and (v.estado in ('borrador', 'devuelta')
         or (v.estado = 'en_revision' and privado.es_gerencia())))
$$;

create function privado.partida_abierta(p_partida uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.partidas p
                 where p.id = p_partida and privado.version_abierta(p.version_id))
$$;

create function privado.actualizar_total() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.version_id end,
      case when tg_op <> 'DELETE' then new.version_id end]) x where x is not null
  loop
    update public.versiones set total = privado.sumar_version(id, iva) where id = v;
  end loop;
  return null;
end $$;
create trigger actualizar_total after insert or update or delete on public.partidas
  for each row execute function privado.actualizar_total();

-- Al aprobar una versión, la cotización pasa a «Cotizado».
create function privado.version_aprobada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.cotizaciones
     set estado = case when estado in ('Por cotizar', 'Enviado', 'Rechazado')
                       then 'Cotizado' else estado end,
         fecha_cotizacion = (now() at time zone 'America/Guatemala')::date
   where id = new.cotizacion_id;
  return null;
end $$;
create trigger version_aprobada after update on public.versiones
  for each row when (old.estado <> 'aprobada' and new.estado = 'aprobada')
  execute function privado.version_aprobada();

-- ============ 6. INFORMES ============

create function privado.cuidar_informe() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if privado.es_servidor() then return new; end if;
  if tg_op = 'INSERT' then
    perform 1 from public.proyectos where id = new.proyecto_id for update;
    select coalesce(max(numero), 0) + 1 into new.numero
      from public.informes where proyecto_id = new.proyecto_id;
    new.estado := 'borrador';
    return new;
  end if;
  new.proyecto_id := old.proyecto_id;
  new.numero := old.numero;
  if old.estado = 'final' then
    -- De un informe final solo se registra la fecha de entrega.
    if (to_jsonb(new) - 'fecha_entrega') <> (to_jsonb(old) - 'fecha_entrega') then
      raise exception 'Un informe final no se edita: crea la siguiente versión.';
    end if;
  end if;
  return new;
end $$;
create trigger b_cuidar before insert or update on public.informes
  for each row execute function privado.cuidar_informe();

create function privado.informe_abierto(p_informe uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.informes where id = p_informe and estado = 'borrador')
$$;

-- ============ 7. HISTORIAL ============

create function privado.registrar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  cambios text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into cambios from jsonb_object_keys(n) k
     where n -> k is distinct from o -> k and k not in ('rev', 'actualizado_en');
    if cambios is null then return null; end if;
  end if;
  insert into public.historial (usuario_id, tabla, registro_id, accion, campos,
                                estado_antes, estado_despues, solo_gerencia)
  values ((select auth.uid()), tg_table_name,
          coalesce(n ->> 'id', o ->> 'id', n ->> 'partida_id', o ->> 'partida_id'),
          case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'cambiar' else 'borrar' end,
          cambios, o ->> 'estado', n ->> 'estado',
          tg_argv[0] = 'gerencia' or coalesce((coalesce(n, o) ->> 'solo_gerencia')::boolean, false));
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['clientes','proyectos','cotizaciones','versiones','partidas',
                           'informes','hallazgos','archivos','equipos','listas_precios'] loop
    execute format('create trigger zz_historial after insert or update or delete on public.%I
      for each row execute function privado.registrar(''todos'')', t);
  end loop;
  foreach t in array array['usuarios','cotizaciones_proveedor','partidas_proveedor',
                           'costos_partida','listas_costos'] loop
    execute format('create trigger zz_historial after insert or update or delete on public.%I
      for each row execute function privado.registrar(''gerencia'')', t);
  end loop;
end $$;

-- ============ 8. ACCIONES QUE LLAMA LA APP ============

-- Copia la última versión a un borrador nuevo, con sus costos, sin mostrarlos.
create function public.nueva_version(p_version uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare nueva uuid := gen_random_uuid(); p record; np uuid;
begin
  if not privado.es_activo() then raise exception 'Sin permiso.'; end if;
  insert into public.versiones (id, cotizacion_id, numero, contenido, calculo_solar,
      lista_precios_id, materiales_incluidos, iva, forma_pago, plazo_entrega, validez_dias, firma_id)
    select nueva, cotizacion_id, 0, contenido, calculo_solar, lista_precios_id,
           materiales_incluidos, iva, forma_pago, plazo_entrega, validez_dias, firma_id
    from public.versiones where id = p_version;
  if not found then raise exception 'La versión no existe.'; end if;
  for p in select * from public.partidas where version_id = p_version loop
    insert into public.partidas (version_id, orden, descripcion, detalle, cantidad, unidad, precio_unitario)
      values (nueva, p.orden, p.descripcion, p.detalle, p.cantidad, p.unidad, p.precio_unitario)
      returning id into np;
    insert into public.costos_partida (partida_id, costo_unitario, margen, partida_proveedor_id)
      select np, costo_unitario, margen, partida_proveedor_id
      from public.costos_partida where partida_id = p.id;
  end loop;
  return nueva;
end $$;

-- Convierte costos + margen en la lista de venta que ven los técnicos.
create function public.publicar_precios(p_lista_costos uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.listas_costos; nueva uuid;
begin
  if not privado.es_gerencia() then raise exception 'Solo gerencia publica precios.'; end if;
  select * into c from public.listas_costos where id = p_lista_costos for update;
  if not found then raise exception 'La lista de costos no existe.'; end if;
  if c.lista_precios_id is not null then raise exception 'Esa lista ya fue publicada.'; end if;
  if c.parametros::text ~* '"(costo|margen)[^"]*"\s*:' then
    raise exception 'Los parámetros no pueden incluir costos ni margen.';
  end if;
  insert into public.listas_precios (precios, parametros, publicado_por)
    select coalesce(jsonb_object_agg(k, round(v::numeric * (1 + c.margen / 100), 4)), '{}'),
           c.parametros, (select auth.uid())
    from jsonb_each_text(c.costos) as e (k, v)
    returning id into nueva;
  update public.listas_costos set lista_precios_id = nueva where id = c.id;
  return nueva;
end $$;

-- ============ 9. REGISTRO (mismas columnas que la hoja actual) ============

create view public.registro with (security_invoker = true) as
select p.codigo || coalesce('-' || c.sufijo, '') as codigo,
       cl.nombre as cliente,
       c.titulo as proyecto,
       u.nombre as responsable,
       c.fecha_cotizacion,
       v.total as monto,
       v.materiales_incluidos,
       c.estado,
       c.fecha_envio,
       c.estado = 'Enviado' and c.fecha_envio + v.validez_dias
         < (now() at time zone 'America/Guatemala')::date as vencida,
       c.fecha_inicio,
       c.fecha_fin,
       (select max(i.fecha_entrega) from public.informes i
         where i.proyecto_id = p.id and c.sufijo is null) as informe_entregado,
       c.notas,
       c.id as cotizacion_id,
       p.id as proyecto_id
from public.cotizaciones c
join public.proyectos p on p.id = c.proyecto_id
join public.clientes cl on cl.id = p.cliente_id
left join public.usuarios u on u.id = p.responsable_id
left join lateral (select * from public.versiones x
                   where x.cotizacion_id = c.id and x.estado = 'aprobada'
                   order by x.numero desc limit 1) v on true;

-- ============ 10. PERMISOS ============

do $$ declare t text; begin
  foreach t in array array['usuarios','clientes','proyectos','cotizaciones','versiones','partidas',
      'cotizaciones_proveedor','partidas_proveedor','costos_partida','informes','hallazgos',
      'archivos','equipos','listas_precios','listas_costos','historial'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke all on public.registro from anon, authenticated;
grant select on public.registro to authenticated, service_role;

grant update (nombre, nivel, activo, telefono, cargo) on public.usuarios to authenticated;
grant insert, update on public.clientes, public.proyectos, public.cotizaciones,
  public.versiones, public.informes, public.equipos to authenticated;
grant insert, update, delete on public.partidas, public.hallazgos, public.archivos,
  public.cotizaciones_proveedor, public.partidas_proveedor, public.costos_partida to authenticated;
grant insert on public.listas_costos to authenticated;

-- Lectura para los dos niveles
create policy leer on public.usuarios for select to authenticated using ((select privado.es_activo()));
create policy leer on public.clientes for select to authenticated using ((select privado.es_activo()));
create policy leer on public.proyectos for select to authenticated using ((select privado.es_activo()));
create policy leer on public.cotizaciones for select to authenticated using ((select privado.es_activo()));
create policy leer on public.versiones for select to authenticated using ((select privado.es_activo()));
create policy leer on public.partidas for select to authenticated using ((select privado.es_activo()));
create policy leer on public.informes for select to authenticated using ((select privado.es_activo()));
create policy leer on public.hallazgos for select to authenticated using ((select privado.es_activo()));
create policy leer on public.equipos for select to authenticated using ((select privado.es_activo()));
create policy leer on public.listas_precios for select to authenticated using ((select privado.es_activo()));
create policy leer on public.archivos for select to authenticated
  using ((select privado.es_gerencia()) or ((select privado.es_activo()) and not solo_gerencia));
create policy leer on public.historial for select to authenticated
  using ((select privado.es_gerencia()) or ((select privado.es_activo()) and not solo_gerencia));

-- Trabajo diario: los dos niveles
create policy crear on public.clientes for insert to authenticated with check ((select privado.es_activo()));
create policy cambiar on public.clientes for update to authenticated
  using ((select privado.es_activo())) with check ((select privado.es_activo()));
create policy crear on public.proyectos for insert to authenticated with check ((select privado.es_activo()));
create policy cambiar on public.proyectos for update to authenticated
  using ((select privado.es_activo())) with check ((select privado.es_activo()));
create policy crear on public.cotizaciones for insert to authenticated with check ((select privado.es_activo()));
create policy cambiar on public.cotizaciones for update to authenticated
  using ((select privado.es_gerencia()) or ((select privado.es_activo()) and estado = 'Por cotizar'))
  with check ((select privado.es_activo()));
create policy crear on public.versiones for insert to authenticated with check ((select privado.es_activo()));
create policy cambiar on public.versiones for update to authenticated
  using ((select privado.es_activo())) with check ((select privado.es_activo()));
create policy crear on public.informes for insert to authenticated with check ((select privado.es_activo()));
create policy cambiar on public.informes for update to authenticated
  using ((select privado.es_activo())) with check ((select privado.es_activo()));

create policy crear on public.partidas for insert to authenticated
  with check ((select privado.es_activo()) and privado.version_abierta(version_id));
create policy cambiar on public.partidas for update to authenticated
  using ((select privado.es_activo()) and privado.version_abierta(version_id))
  with check ((select privado.es_activo()) and privado.version_abierta(version_id));
create policy borrar on public.partidas for delete to authenticated
  using ((select privado.es_activo()) and privado.version_abierta(version_id));

create policy crear on public.hallazgos for insert to authenticated
  with check ((select privado.es_activo()) and privado.informe_abierto(informe_id));
-- Un hallazgo de un informe final todavía puede enlazarse a su cotización (ver disparador).
create policy cambiar on public.hallazgos for update to authenticated
  using ((select privado.es_activo())) with check ((select privado.es_activo()));
create policy borrar on public.hallazgos for delete to authenticated
  using ((select privado.es_activo()) and privado.informe_abierto(informe_id));

create policy crear on public.archivos for insert to authenticated
  with check ((select privado.es_gerencia()) or ((select privado.es_activo()) and not solo_gerencia));
create policy cambiar on public.archivos for update to authenticated
  using ((select privado.es_gerencia()) or ((select privado.es_activo()) and not solo_gerencia))
  with check ((select privado.es_gerencia()) or ((select privado.es_activo()) and not solo_gerencia));
create policy borrar on public.archivos for delete to authenticated
  using ((select privado.es_gerencia()) or
         ((select privado.es_activo()) and not solo_gerencia and creado_por = (select auth.uid())
          and version_id is null and (informe_id is null or privado.informe_abierto(informe_id))));

create function privado.cuidar_hallazgo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if privado.es_servidor() then return new; end if;
  new.id := old.id;
  new.informe_id := old.informe_id;
  if not privado.informe_abierto(old.informe_id)
     and (to_jsonb(new) - 'cotizacion_id') <> (to_jsonb(old) - 'cotizacion_id') then
    raise exception 'Un informe final no se edita: crea la siguiente versión.';
  end if;
  return new;
end $$;
create trigger b_cuidar before update on public.hallazgos
  for each row execute function privado.cuidar_hallazgo();

-- Solo gerencia
create policy cambiar on public.usuarios for update to authenticated
  using ((select privado.es_gerencia())) with check ((select privado.es_gerencia()));
create policy crear on public.equipos for insert to authenticated with check ((select privado.es_gerencia()));
create policy cambiar on public.equipos for update to authenticated
  using ((select privado.es_gerencia())) with check ((select privado.es_gerencia()));
create policy gerencia on public.cotizaciones_proveedor for all to authenticated
  using ((select privado.es_gerencia())) with check ((select privado.es_gerencia()));
create policy gerencia on public.partidas_proveedor for all to authenticated
  using ((select privado.es_gerencia())) with check ((select privado.es_gerencia()));
create policy leer on public.costos_partida for select to authenticated using ((select privado.es_gerencia()));
create policy crear on public.costos_partida for insert to authenticated
  with check ((select privado.es_gerencia()) and privado.partida_abierta(partida_id));
create policy cambiar on public.costos_partida for update to authenticated
  using ((select privado.es_gerencia()) and privado.partida_abierta(partida_id))
  with check ((select privado.es_gerencia()) and privado.partida_abierta(partida_id));
create policy borrar on public.costos_partida for delete to authenticated
  using ((select privado.es_gerencia()) and privado.partida_abierta(partida_id));
create policy leer on public.listas_costos for select to authenticated using ((select privado.es_gerencia()));
create policy crear on public.listas_costos for insert to authenticated
  with check ((select privado.es_gerencia()) and lista_precios_id is null);

-- Funciones: nada para visitantes sin cuenta
revoke execute on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated, service_role;
revoke execute on function public.nueva_version(uuid), public.publicar_precios(uuid) from public, anon;
grant execute on function public.nueva_version(uuid), public.publicar_precios(uuid) to authenticated;

-- ============ 11. ARCHIVOS (fotos, PDF y Word) ============

insert into storage.buckets (id, name, public, file_size_limit) values
  ('archivos', 'archivos', false, 20971520),
  ('gerencia', 'gerencia', false, 20971520);

create policy egr_leer on storage.objects for select to authenticated using (
  (bucket_id = 'archivos' and (select privado.es_activo())) or
  (bucket_id = 'gerencia' and (select privado.es_gerencia())));
create policy egr_subir on storage.objects for insert to authenticated with check (
  (bucket_id = 'archivos' and (select privado.es_activo())) or
  (bucket_id = 'gerencia' and (select privado.es_gerencia())));
create policy egr_borrar on storage.objects for delete to authenticated using (
  (bucket_id = 'gerencia' and (select privado.es_gerencia())) or
  (bucket_id = 'archivos' and ((select privado.es_gerencia()) or
     ((select privado.es_activo()) and owner_id = (select auth.uid())::text))));

commit;
