#!/usr/bin/env bash
# Restaura una copia cifrada en una base vacía y la verifica (T-62 #381).
#
# Uso: RESPALDO_CLAVE=… RESTAURAR_DATABASE_URL=… scripts/respaldo/restaurar.sh <copia.tar.enc>
#
# - RESTAURAR_DATABASE_URL: URL directa de la base DESTINO, que debe existir y estar vacía (sin
#   tablas en public). El script se niega a escribir en una base con tablas, y en la misma URL de
#   RESPALDO_DATABASE_URL si está definida.
# - RESPALDO_CLAVE: la clave con la que se cifró la copia.
#
# Pasos: descifra, crea los roles que falten (sql/preparar-roles.sql), restaura con pg_restore en
# una sola transacción y sin dueños (--no-owner), y verifica con verificar.sh. No toca la aplicación:
# cambiar la conexión es un paso aparte (README, «Restaurar la base»).
set -euo pipefail

DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=comun.sh
source "$DIR/comun.sh"

copia=${1:-}
[[ -f "$copia" ]] || fallar 'Uso: scripts/respaldo/restaurar.sh <copia.tar.enc>'
requerir_variable RESTAURAR_DATABASE_URL 'URL directa de la base vacía donde se restaura'
requerir_variable RESPALDO_CLAVE 'clave con la que se cifró la copia'
requerir_herramientas pg_restore psql node tar
if [[ -n "${RESPALDO_DATABASE_URL:-}" && "$RESPALDO_DATABASE_URL" == "$RESTAURAR_DATABASE_URL" ]]; then
  fallar 'RESTAURAR_DATABASE_URL es la misma base que RESPALDO_DATABASE_URL: restaura siempre en una base nueva.'
fi

inicio=$SECONDS
trabajo=$(mktemp -d)
trap 'rm -rf "$trabajo"' EXIT

paso 'Descifrando la copia'
node "$DIR/cifrado.mjs" descifrar "$copia" "$trabajo/copia.tar"
tar -C "$trabajo" -xf "$trabajo/copia.tar"
rm "$trabajo/copia.tar"
carpeta=$(find "$trabajo" -mindepth 1 -maxdepth 1 -type d -name 'novit-respaldo-*' | head -n 1)
[[ -n "$carpeta" && -f "$carpeta/base.dump" ]] || fallar 'La copia no tiene base.dump: no es una copia de respaldar.sh.'
sed 's/^/    /' "$carpeta/manifiesto.txt"

comprobar_version pg_restore "$RESTAURAR_DATABASE_URL"
tablas=$(psql -X -A -t -q -d "$RESTAURAR_DATABASE_URL" -c \
  "SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')")
[[ "$tablas" == 0 ]] || fallar "La base destino no está vacía (${tablas} tablas en public). Restaura en una base nueva."

paso 'Preparando los roles'
psql -X -q -v ON_ERROR_STOP=1 -v roles="$(paste -sd, "$carpeta/roles.txt")" \
  -d "$RESTAURAR_DATABASE_URL" -f "$DIR/sql/preparar-roles.sql"

paso 'Restaurando con pg_restore (una sola transacción)'
inicio_restauracion=$SECONDS
pg_restore --no-owner --exit-on-error --single-transaction \
  --dbname="$RESTAURAR_DATABASE_URL" "$carpeta/base.dump"
paso "pg_restore terminó en $(duracion "$inicio_restauracion")"

"$DIR/verificar.sh" "$RESTAURAR_DATABASE_URL" "$carpeta"
paso "Restauración completa y verificada en $(duracion "$inicio")"
