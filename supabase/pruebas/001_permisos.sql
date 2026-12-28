\set ON_ERROR_STOP on
\set QUIET on
-- Datos ficticios. Cada falla detiene la prueba.
create function pg_temp.entrar(u text) returns void language plpgsql as $$
begin perform set_config('request.uid', case u when 'G' then '00000000-0000-0000-0000-000000000001'
  when 'T' then '00000000-0000-0000-0000-000000000002' when 'X' then '00000000-0000-0000-0000-000000000003' else '' end, false); end $$;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FALLA: %', m; end if; raise notice 'ok  %', m; end $$;
create function pg_temp.falla(q text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then raise notice 'ok  % (%)', m, sqlerrm; return; end;
  raise exception 'FALLA: se permitió: %', m; end $$;
create function pg_temp.nada(q text, m text) returns void language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; perform pg_temp.ok(n = 0, m); end $$;

insert into auth.users values
 ('00000000-0000-0000-0000-000000000001','g@x','{"nombre":"Gerencia"}'),
 ('00000000-0000-0000-0000-000000000002','t@x','{"nombre":"Tecnico"}'),
 ('00000000-0000-0000-0000-000000000003','x@x','{"nivel":"gerencia","activo":true}');
select pg_temp.ok((select count(*)=3 from usuarios where not activo and nivel='tecnico'),'cuenta nueva entra inactiva y como técnico');
insert into empresa (datos) values ('{}');
update usuarios set activo=true, nivel='gerencia' where correo='g@x';
update usuarios set activo=true where correo='t@x';

set role anon;
select pg_temp.falla('select * from clientes','visitante sin cuenta no lee');
select pg_temp.falla('select nueva_version(gen_random_uuid())','visitante sin cuenta no llama funciones');
reset role; set role authenticated;
select pg_temp.entrar('X');
select pg_temp.ok((select count(*)=0 from usuarios),'usuario inactivo no ve nada');
select pg_temp.falla($$insert into clientes(nombre) values('a')$$,'usuario inactivo no crea');

select pg_temp.entrar('T');
insert into clientes(id,nombre) values('10000000-0000-0000-0000-000000000001','Cliente prueba');
insert into proyectos(id,cliente_id,nombre,anio,consecutivo) values('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','P1',1999,500);
insert into proyectos(id,cliente_id,nombre) values('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','P2');
select pg_temp.ok((select string_agg(right(codigo,3),',' order by codigo)='001,002' and min(anio)=extract(year from now() at time zone 'America/Guatemala') from proyectos),'el código lo asigna la base, no el teléfono');
insert into cotizaciones(id,proyecto_id,titulo,estado) values('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','C','Aprobado');
insert into cotizaciones(proyecto_id,titulo) values('20000000-0000-0000-0000-000000000001','Ca');
insert into cotizaciones(proyecto_id,titulo) values('20000000-0000-0000-0000-000000000001','Cb');
select pg_temp.ok((select string_agg(coalesce(sufijo,'-'),'' order by sufijo nulls first)='-AB' and bool_and(estado='Por cotizar') from cotizaciones),'sufijos -, A, B y estado inicial fijo');
insert into versiones(id,cotizacion_id,estado,total,iva) values('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','aprobada',999,'se_suma');
insert into partidas(id,version_id,descripcion,cantidad,precio_unitario) values('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','A',2,100),('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','B',1,50);
select pg_temp.ok((select estado='borrador' and total=280 and numero=1 from versiones),'versión nace borrador y total = 250 + IVA');
update versiones set total=1;
select pg_temp.ok((select total=280 from versiones),'el técnico no puede forzar el total');
update versiones set iva='incluido';
select pg_temp.ok((select total=250 from versiones),'cambiar el IVA recalcula el total');
select pg_temp.falla($$update versiones set calculo_solar='{"r":{"costo":5}}'$$,'el cálculo solar no acepta costos');
select pg_temp.falla($$update versiones set estado='aprobada'$$,'técnico no aprueba');
select pg_temp.falla($$update cotizaciones set estado='Enviado'$$,'técnico no marca enviada');
select pg_temp.falla($$insert into costos_partida values('50000000-0000-0000-0000-000000000001',80,25)$$,'técnico no escribe costos');
select pg_temp.falla($$insert into cotizaciones_proveedor(proyecto_id,proveedor,precios_con_iva) values('20000000-0000-0000-0000-000000000001','x',true)$$,'técnico no escribe proveedores');
select pg_temp.falla($$insert into listas_precios(precios,parametros) values('{}','{}')$$,'técnico no publica precios');
select pg_temp.nada($$update usuarios set nivel='gerencia' where correo='t@x'$$,'técnico no se sube de nivel');
update versiones set estado='en_revision';
select pg_temp.falla($$update versiones set forma_pago='x'$$,'en revisión el técnico ya no edita');
select pg_temp.nada($$update partidas set precio_unitario=1$$,'en revisión el técnico no cambia partidas');

select pg_temp.entrar('G');
insert into costos_partida values('50000000-0000-0000-0000-000000000001',80,25);
update versiones set estado='devuelta', comentario_revision='Falta detalle';
select pg_temp.entrar('T');
select pg_temp.nada($$update empresa set datos='{}'$$,'técnico no cambia el membrete');
select pg_temp.ok((select count(*)=0 from costos_partida),'técnico no ve costos');
select pg_temp.ok((select count(*)=0 from historial where tabla='costos_partida'),'el historial no le muestra costos');
update partidas set precio_unitario=60 where descripcion='B';
update versiones set estado='en_revision', comentario_revision='borrado';
select pg_temp.ok((select total=260 and comentario_revision='Falta detalle' from versiones),'devuelta: el técnico corrige y conserva el comentario');
select pg_temp.entrar('G');
select pg_temp.falla($$update cotizaciones set estado='Enviado' where sufijo is null$$,'no se envía sin versión aprobada');
update versiones set estado='aprobada';
select pg_temp.ok((select estado='Cotizado' and fecha_cotizacion is not null from cotizaciones where sufijo is null),'aprobar pasa a Cotizado');
select pg_temp.falla($$update versiones set forma_pago='x'$$,'ni gerencia edita una versión aprobada');
select pg_temp.nada($$update partidas set precio_unitario=1$$,'partidas aprobadas quedan congeladas');
select pg_temp.nada($$update costos_partida set costo_unitario=1$$,'costos aprobados quedan congelados');
update cotizaciones set estado='Enviado' where sufijo is null;
select pg_temp.falla($$update cotizaciones set estado='Rechazado' where sufijo is null$$,'rechazo exige motivo');
select pg_temp.falla($$update cotizaciones set estado='Finalizado' where sufijo is null$$,'no se salta estados');
select pg_temp.ok((select monto=260 and estado='Enviado' and not vencida from registro where codigo like '%-001'),'el Registro muestra monto y estado');

select pg_temp.entrar('T');
select nueva_version('40000000-0000-0000-0000-000000000001') as v2 \gset
select pg_temp.ok((select numero=2 and estado='borrador' and total=260 from versiones where id=:'v2'),'versión 2 copia las partidas');
select pg_temp.ok((select count(*)=0 from costos_partida),'copiar no le revela costos');
select pg_temp.entrar('G');
select pg_temp.ok((select count(*)=2 from costos_partida),'gerencia ve los costos copiados');
update versiones set estado='aprobada' where id=:'v2';
select pg_temp.ok((select estado='Cotizado' and fecha_envio is null from cotizaciones where sufijo is null),'nueva versión aprobada vuelve a Cotizado');
insert into listas_costos(id,costos,margen,parametros) values('60000000-0000-0000-0000-000000000001','{"modulo":100,"mano_obra_wp":1.5}',20,'{"iva":12}');
select publicar_precios('60000000-0000-0000-0000-000000000001') is not null as p \gset
select pg_temp.falla($$select publicar_precios('60000000-0000-0000-0000-000000000001')$$,'no se publica dos veces');
insert into listas_costos(id,costos,margen,parametros) values('60000000-0000-0000-0000-000000000002','{}',20,'{"a":{"margen":20}}');
select pg_temp.falla($$select publicar_precios('60000000-0000-0000-0000-000000000002')$$,'no se publica el margen en parámetros');
select pg_temp.falla($$update usuarios set activo=false where correo='g@x'$$,'no se desactiva a la última persona de gerencia');
insert into archivos(proyecto_id,tipo,ruta,solo_gerencia) values('20000000-0000-0000-0000-000000000001','pdf','g/1.pdf',true);
insert into storage.objects(bucket_id,name) values('gerencia','g/1.pdf');

select pg_temp.entrar('T');
select pg_temp.ok((select (precios->>'modulo')::numeric=120 and (precios->>'mano_obra_wp')::numeric=1.8 from listas_precios),'técnico ve precio de venta');
select pg_temp.ok((select count(*)=0 from listas_costos),'técnico no ve la lista de costos');
select pg_temp.falla($$select publicar_precios('60000000-0000-0000-0000-000000000001')$$,'técnico no publica');
select pg_temp.ok((select count(*)=0 from archivos)and(select count(*)=0 from storage.objects),'técnico no ve archivos de gerencia');
select pg_temp.falla($$insert into storage.objects(bucket_id,name) values('gerencia','x')$$,'técnico no sube a gerencia');
insert into informes(id,proyecto_id,titulo) values('70000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','I');
insert into hallazgos(informe_id,descripcion) values('70000000-0000-0000-0000-000000000001','H');
update informes set estado='final';
select pg_temp.falla($$update informes set titulo='z'$$,'informe final no se edita');
update informes set fecha_entrega=current_date;
select pg_temp.falla($$update hallazgos set descripcion='z'$$,'hallazgo de informe final no se edita');
update hallazgos set cotizacion_id='30000000-0000-0000-0000-000000000001';
select pg_temp.ok((select cotizacion_id is not null from hallazgos),'hallazgo se enlaza a su cotización');
select id from guardar_informe('70000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',null,'71000000-0000-0000-0000-000000000001','{"titulo":"J","contenido":{"version":1}}','[{"id":"72000000-0000-0000-0000-000000000001","orden":0,"equipo":"M","descripcion":"H1"},{"id":"72000000-0000-0000-0000-000000000002","orden":1,"descripcion":"H2"}]') \gset
update hallazgos set cotizacion_id='30000000-0000-0000-0000-000000000001' where id='72000000-0000-0000-0000-000000000001';
select rev from informes where id='70000000-0000-0000-0000-000000000002' \gset
select id from guardar_informe('70000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',:rev,'71000000-0000-0000-0000-000000000002','{"titulo":"J2","contenido":{}}','[{"id":"72000000-0000-0000-0000-000000000001","orden":0,"descripcion":"H1b"}]') \gset
select pg_temp.ok((select string_agg(descripcion||(cotizacion_id is not null),',')='H1btrue' from hallazgos where informe_id='70000000-0000-0000-0000-000000000002'),'guardar informe reemplaza hallazgos y conserva su cotización');
select pg_temp.falla($$select guardar_informe('70000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',1,'71000000-0000-0000-0000-000000000003','{"titulo":"K"}','[]')$$,'un informe con copia vieja no pisa la nueva');
select pg_temp.falla($$select guardar_informe('70000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',(select rev from informes where id='70000000-0000-0000-0000-000000000001'),'71000000-0000-0000-0000-000000000004','{"titulo":"K"}','[]')$$,'guardar no cambia un informe cerrado');
select pg_temp.falla($$delete from proyectos$$,'nadie borra proyectos');
with u as (update clientes set nombre='N' where rev=99 returning 1) select pg_temp.ok((select count(*)=0 from u),'una copia vieja no pisa la nueva');
reset role;
select pg_temp.entrar('');
select pg_temp.ok((select bool_and(relrowsecurity) and count(*)=17 from pg_class where relnamespace='public'::regnamespace and relkind='r'),'17 tablas, todas con RLS');
update usuarios set activo=false where correo='t@x';
set role authenticated; select pg_temp.entrar('T');
select pg_temp.ok((select count(*)=0 from proyectos),'usuario desactivado pierde el acceso de inmediato');
