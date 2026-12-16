# Funciones compartidas por los scripts de respaldo (T-62 #381). Se cargan con `source`.
# Nunca imprimen URL de conexión ni claves.

fallar() {
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then
    printf '::error::%s\n' "$*" >&2
  else
    printf 'ERROR: %s\n' "$*" >&2
  fi
  exit 1
}

paso() {
  printf '==> %s\n' "$*"
}

# requerir_variable NOMBRE "qué es": falla con un mensaje claro si la variable está vacía.
requerir_variable() {
  local nombre=$1 descripcion=$2
  if [[ -z "${!nombre:-}" ]]; then
    fallar "Falta la variable ${nombre}: ${descripcion}. En GitHub Actions es un secret del repositorio (README, «Copia de seguridad»)."
  fi
}

requerir_herramientas() {
  local herramienta
  for herramienta in "$@"; do
    command -v "$herramienta" >/dev/null 2>&1 ||
      fallar "No se encontró «${herramienta}». Instala el cliente de PostgreSQL 18 y Node.js 24 (README, «Copia de seguridad»)."
  done
}

# version_mayor_cliente pg_dump → 18
version_mayor_cliente() {
  "$1" --version | sed -E 's/^[^0-9]*([0-9]+).*/\1/'
}

# version_mayor_servidor URL → 18
version_mayor_servidor() {
  local num
  num=$(psql -X -A -t -q -d "$1" -c 'SHOW server_version_num') ||
    fallar 'No se pudo conectar a la base de datos. Revisa la URL (sin mostrarla) y que la base responda.'
  echo $((num / 10000))
}

# comprobar_version herramienta URL: pg_dump y pg_restore deben ser de la versión del servidor o mayor.
comprobar_version() {
  local cliente servidor
  cliente=$(version_mayor_cliente "$1")
  servidor=$(version_mayor_servidor "$2")
  if ((cliente < servidor)); then
    fallar "${1} es de PostgreSQL ${cliente} y el servidor es ${servidor}: usa el cliente de PostgreSQL ${servidor} o mayor."
  fi
}

# Segundos transcurridos desde $1 (SECONDS de bash).
duracion() {
  echo "$((SECONDS - $1)) s"
}
