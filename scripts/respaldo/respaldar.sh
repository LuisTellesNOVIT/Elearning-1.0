#!/usr/bin/env bash
# Copia lógica diaria y cifrada de la base (T-62 #381, §11 «Respaldo»).
#
# Uso: RESPALDO_DATABASE_URL=… RESPALDO_CLAVE=… scripts/respaldo/respaldar.sh <carpeta de salida>
#
# - RESPALDO_DATABASE_URL: URL directa (sin pooler) del dueño de las tablas. En Neon, la que
#   termina en el host sin «-pooler» (la misma que DATABASE_URL_UNPOOLED en Vercel).
# - RESPALDO_CLAVE: clave de cifrado de al menos 32 caracteres.
#
# Deja <carpeta>/novit-respaldo-AAAAMMDDTHHMMSSZ.tar.enc: un tar cifrado con AES-256-GCM
# (cifrado.mjs) que contiene base.dump (pg_dump, formato custom), datos.txt y seguridad.txt (firma
# para verificar la restauración), roles.txt y manifiesto.txt. Imprime la ruta en la última línea.
set -euo pipefail

DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=comun.sh
source "$DIR/comun.sh"

salida=${1:-}
[[ -n "$salida" ]] || fallar 'Uso: scripts/respaldo/respaldar.sh <carpeta de salida>'
requerir_variable RESPALDO_DATABASE_URL 'URL directa (sin pooler) de la base que se copia'
requerir_variable RESPALDO_CLAVE 'clave con la que se cifra la copia (al menos 32 caracteres)'
requerir_herramientas pg_dump psql node tar
mkdir -p "$salida"
salida=$(cd "$salida" && pwd)

inicio=$SECONDS
comprobar_version pg_dump "$RESPALDO_DATABASE_URL"

trabajo=$(mktemp -d)
trap 'rm -rf "$trabajo"' EXIT
nombre="novit-respaldo-$(date -u +%Y%m%dT%H%M%SZ)"
carpeta="$trabajo/$nombre"
mkdir -m 700 "$carpeta"

paso 'Copiando la base con pg_dump (instantánea consistente)'
export RESPALDO_DATABASE_URL
export RESPALDO_CARPETA="$carpeta"
PGAPPNAME=novit-respaldo psql -X -q -v ON_ERROR_STOP=1 \
  -v archivo_datos="$carpeta/datos.txt" \
  -v archivo_seguridad="$carpeta/seguridad.txt" \
  -v archivo_roles="$carpeta/roles.txt" \
  -v archivo_manifiesto="$carpeta/manifiesto.txt" \
  -d "$RESPALDO_DATABASE_URL" -f "$DIR/sql/respaldar.sql"
[[ -f "$carpeta/.volcado-ok" && -s "$carpeta/base.dump" ]] || fallar 'pg_dump no terminó bien: la copia no se guardó.'
rm "$carpeta/.volcado-ok"
{
  echo "pg_dump=$(pg_dump --version)"
  echo "tablas=$(wc -l <"$carpeta/datos.txt" | tr -d ' ')"
  echo "filas=$(awk -F'|' '{ s += $2 } END { print s + 0 }' "$carpeta/datos.txt")"
} >>"$carpeta/manifiesto.txt"

paso 'Cifrando la copia (AES-256-GCM)'
tar -C "$trabajo" -cf "$trabajo/$nombre.tar" "$nombre"
node "$DIR/cifrado.mjs" cifrar "$trabajo/$nombre.tar" "$salida/$nombre.tar.enc"

paso "Copia lista en $(duracion "$inicio"):"
sed 's/^/    /' "$carpeta/manifiesto.txt"
echo "    tamaño=$(wc -c <"$salida/$nombre.tar.enc" | tr -d ' ') bytes"
echo "$salida/$nombre.tar.enc"
