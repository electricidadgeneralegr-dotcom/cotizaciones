#!/usr/bin/env bash
# Prueba completa en local: base de datos nueva, permisos, PostgREST y la app en un navegador.
# Necesita PostgreSQL, Node, Playwright y el binario postgrest (variable POSTGREST).
set -euo pipefail
cd "$(dirname "$0")/.."
B=${PGBIN:-/usr/lib/postgresql/16/bin}; D=$(mktemp -d); chmod 755 "$D"
como() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
trap 'kill $(jobs -p) 2>/dev/null || true; como "$B/pg_ctl -D $D/d stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
como "$B/initdb -U postgres -A trust -D $D/d >/dev/null 2>&1; $B/pg_ctl -D $D/d -o '-p 5544 -k $D' -l $D/log -w start >/dev/null"
P="psql -h $D -p 5544 -U postgres -v ON_ERROR_STOP=1 -q -At"
for base in permisos app; do
  $P -c "create database $base"
  for f in supabase/pruebas/000_entorno_local.sql supabase/migrations/*.sql; do $P -d $base -f "$f"; done
done
$P -d permisos -f supabase/pruebas/001_permisos.sql 2>&1 | sed 's/.*NOTICE:  //' | grep -v '^$' > "$D/permisos"
echo "Permisos: $(grep -c '^ok' "$D/permisos") correctos"
$P -d app -c "insert into auth.users values ('00000000-0000-0000-0000-000000000001','g@prueba.gt','{\"nombre\":\"Gina Gerente\"}'),('00000000-0000-0000-0000-000000000002','t@prueba.gt','{\"nombre\":\"Tomás Técnico\"}');
  update usuarios set activo=true, nivel=case when correo like 'g%' then 'gerencia' else 'tecnico' end;"
export PGRST_DB_URI="postgres://postgres@localhost:5544/app" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
  PGRST_JWT_SECRET=clave-de-prueba-local-de-32-caracteres-o-mas PGRST_SERVER_PORT=3055 PGRST_LOG_LEVEL=crit
"$POSTGREST" >"$D/pgrst" 2>&1 &
node pruebas/servidor.mjs 8090 3055 &
sleep 2
BASE_PRUEBA="$P -d app" node pruebas/app.mjs
