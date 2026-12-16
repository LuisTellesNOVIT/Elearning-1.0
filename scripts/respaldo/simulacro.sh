#!/usr/bin/env bash
# Simulacro completo de restauración (T-62 #381, §11 «prueba de restauración mensual»).
#
# Uso: RESPALDO_CLAVE=… RESTAURAR_DATABASE_URL=… scripts/respaldo/simulacro.sh <copia.tar.enc>
#   Opcionales: PROBAR_API_IDENTIFICADOR y PROBAR_API_CLAVE (una cuenta que exista en la copia).
#
# 1. restaurar.sh: restaura en la base vacía y verifica datos, auditoría solo inserción y RLS.
# 2. migrate:verificar: el esquema restaurado es el que piden schema.prisma y las migraciones.
# 3. probar-api.mjs: la API compilada arranca contra la base restaurada y responde con sus datos.
# Requiere `pnpm install` y `pnpm --filter @novit/api build`. Imprime la duración de cada paso.
set -euo pipefail

DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
RAIZ=$(cd "$DIR/../.." && pwd)
# shellcheck source=comun.sh
source "$DIR/comun.sh"

copia=${1:-}
[[ -f "$copia" ]] || fallar 'Uso: scripts/respaldo/simulacro.sh <copia.tar.enc>'
requerir_variable RESTAURAR_DATABASE_URL 'URL directa de la base vacía donde se restaura'
requerir_herramientas pnpm
[[ -f "$RAIZ/apps/api/dist/main.js" ]] || fallar 'Falta la API compilada: corre «pnpm --filter @novit/api build».'

inicio=$SECONDS
paso "Simulacro de restauración de $(basename "$copia")"
"$DIR/restaurar.sh" "$copia"
t_restaurar=$(duracion "$inicio")

paso 'Comprobando que el esquema coincide con las migraciones (migrate:verificar)'
t=$SECONDS
(cd "$RAIZ" && DATABASE_URL="$RESTAURAR_DATABASE_URL" pnpm --silent --filter @novit/db migrate:verificar) ||
  fallar 'El esquema restaurado no coincide con schema.prisma y las migraciones.'
t_esquema=$(duracion "$t")

paso 'Arrancando la API contra la base restaurada'
t=$SECONDS
PROBAR_API_DATABASE_URL="$RESTAURAR_DATABASE_URL" node "$DIR/probar-api.mjs"
t_api=$(duracion "$t")

paso "Simulacro completo en $(duracion "$inicio"): restaurar y verificar ${t_restaurar}, esquema ${t_esquema}, API ${t_api}"
