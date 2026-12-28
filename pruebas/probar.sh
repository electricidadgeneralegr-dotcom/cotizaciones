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
for base in permisos app solar informe gerencia; do
  $P -c "create database $base"
  for f in supabase/pruebas/000_entorno_local.sql supabase/migrations/*.sql; do $P -d $base -f "$f"; done
done
$P -d permisos -f supabase/pruebas/001_permisos.sql 2>&1 | sed 's/.*NOTICE:  //' | grep -v '^$' > "$D/permisos" || { cat "$D/permisos"; exit 1; }
echo "Permisos: $(grep -c '^ok' "$D/permisos") correctos"
node pruebas/solar.mjs
export PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=clave-de-prueba-local-de-32-caracteres-o-mas PGRST_LOG_LEVEL=crit
# Cada recorrido usa su propia base y sus propios puertos, y corren a la vez.
recorrer() { # base, puerto de la app, puerto de PostgREST, prueba
  $P -d "$1" -c "insert into auth.users values ('00000000-0000-0000-0000-000000000001','g@prueba.gt','{\"nombre\":\"Gina Gerente\"}'),('00000000-0000-0000-0000-000000000002','t@prueba.gt','{\"nombre\":\"Tomás Técnico\"}');
    update usuarios set activo=true, nivel=case when correo like 'g%' then 'gerencia' else 'tecnico' end;"
  PGRST_DB_URI="postgres://postgres@localhost:5544/$1" PGRST_SERVER_PORT=$3 "$POSTGREST" >"$D/pgrst-$1" 2>&1 &
  local a=$!
  node pruebas/servidor.mjs "$2" "$3" &
  local b=$!
  sleep 2
  local r=0
  BASE_PRUEBA="$P -d $1" URL_PRUEBA="http://localhost:$2/" node "pruebas/$4" || r=1
  kill $a $b
  return $r
}
# SOLO=informe corre un solo recorrido.
mal=0; pids=()
for r in "app 8090 3055 app.mjs" "solar 8091 3056 solar-app.mjs" "informe 8092 3057 informe-app.mjs" "gerencia 8093 3058 gerencia-app.mjs"; do
  if [ "${SOLO:-${r%% *}}" = "${r%% *}" ]; then recorrer $r & pids+=($!); fi
done
for x in "${pids[@]}"; do wait "$x" || mal=1; done
exit $mal
