#!/usr/bin/env bash
# Verifica una base restaurada contra la firma de su copia (T-62 #381).
#
# Uso: scripts/respaldo/verificar.sh <URL de la base restaurada> <carpeta de la copia descifrada>
#
# 1. Los datos coinciden: misma cantidad de filas y el mismo md5 de filas en cada tabla (datos.txt).
# 2. La seguridad coincide: RLS, políticas, triggers, funciones y permisos (seguridad.txt).
# 3. Comprobaciones activas: la auditoría rechaza TRUNCATE y UPDATE, y novit_app sin contexto no
#    ve filas (comprobaciones.sql). Todo se deshace.
set -euo pipefail

DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=comun.sh
source "$DIR/comun.sh"

url=${1:-}
copia=${2:-}
[[ -n "$url" && -d "$copia" ]] || fallar 'Uso: scripts/respaldo/verificar.sh <URL de la base restaurada> <carpeta de la copia>'
requerir_herramientas psql diff

inicio=$SECONDS
trabajo=$(mktemp -d)
trap 'rm -rf "$trabajo"' EXIT

paso 'Calculando la firma de la base restaurada'
psql -X -q -v ON_ERROR_STOP=1 \
  -v archivo_datos="$trabajo/datos.txt" \
  -v archivo_seguridad="$trabajo/seguridad.txt" \
  -d "$url" -c 'BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY' -f "$DIR/sql/firma.sql" -c 'COMMIT'

errores=0
if diff -u "$copia/datos.txt" "$trabajo/datos.txt" >"$trabajo/datos.diff"; then
  paso "Datos: coinciden las $(wc -l <"$copia/datos.txt" | tr -d ' ') tablas y sus $(awk -F'|' '{ s += $2 } END { print s + 0 }' "$copia/datos.txt") filas"
else
  echo 'Tablas con datos distintos (tabla|filas|md5; - copia, + restaurada):' >&2
  grep -E '^[-+][^-+]' "$trabajo/datos.diff" >&2 || true
  errores=1
fi
if diff -u "$copia/seguridad.txt" "$trabajo/seguridad.txt" >"$trabajo/seguridad.diff"; then
  paso "Seguridad: coinciden RLS, políticas, triggers, funciones y permisos ($(wc -l <"$copia/seguridad.txt" | tr -d ' ') elementos)"
else
  echo 'Elementos de seguridad distintos (- copia, + restaurada):' >&2
  grep -E '^[-+][^-+]' "$trabajo/seguridad.diff" >&2 || true
  errores=1
fi
((errores == 0)) || fallar 'La base restaurada no coincide con la copia.'

paso 'Comprobando auditoría solo inserción y RLS en la base restaurada'
psql -X -q -v ON_ERROR_STOP=1 -d "$url" -f "$DIR/sql/comprobaciones.sql" ||
  fallar 'La base restaurada no pasó las comprobaciones de auditoría y RLS.'

paso "Verificación completa en $(duracion "$inicio")"
