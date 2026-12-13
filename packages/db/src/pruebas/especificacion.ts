// Lectura de la especificación y del esquema Prisma para las pruebas de conformidad (#51).
// Solo se usa en pruebas: no entra al build del paquete.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../../../..');
const carpetaEspecificacion = resolve(raiz, 'docs/especificacion/especificacion');

export const leerEspecificacion = (archivo: string): string =>
  readFileSync(resolve(carpetaEspecificacion, archivo), 'utf8');

export const leerEsquemaPrisma = (): string =>
  readFileSync(resolve(import.meta.dirname, '../../prisma/schema.prisma'), 'utf8');

/** Tablas de la etapa 0 · Cimientos: 4.1, integraciones de plataforma y SSO (4.14) y auditoría (4.15). */
export const TABLAS_ETAPA_0 = [
  'aseguradora',
  'empresa',
  'sede',
  'area',
  'puesto',
  'usuario',
  'rol',
  'permiso',
  'rol_permiso',
  'usuario_rol',
  'codigo_verificacion',
  'dispositivo_confiable',
  'sesion_acceso',
  'token_acceso',
  'integracion',
  'integracion_flujo',
  'conexion_sso',
  'registro_auditoria',
] as const;

/**
 * Decisiones de NOVIT que el esquema ya aplica y la especificación todavía no (#115). Mientras
 * 03-modelo-de-datos.md y 05-enums-y-catalogos.md no las traigan, las pruebas comparan contra esto;
 * cuando lleguen al documento, se compara contra el documento y esto se puede borrar.
 */
export const TABLAS_DE_DECISIONES: Readonly<Record<string, TablaEspecificada>> = {
  // Decisión #115, opción A: tabla común de enlaces de un solo uso.
  token_acceso: {
    nombre: 'token_acceso',
    borradoLogico: false,
    campos: [
      { nombre: 'usuario_id', tipo: 'UUID', nulo: false },
      { nombre: 'empresa_id', tipo: 'UUID', nulo: true },
      { nombre: 'tipo', tipo: 'enum token_acceso_tipo', nulo: false },
      { nombre: 'token_hash', tipo: 'TEXT', nulo: false },
      { nombre: 'expira_en', tipo: 'TIMESTAMPTZ', nulo: false },
      { nombre: 'usado_en', tipo: 'TIMESTAMPTZ', nulo: true },
      { nombre: 'anulado_en', tipo: 'TIMESTAMPTZ', nulo: true },
      { nombre: 'emitido_por', tipo: 'UUID', nulo: true },
    ],
  },
};

export const ENUMS_DE_DECISIONES: Readonly<Record<string, readonly string[]>> = {
  // Decisión #115. `solicitud_aprobada` llega en otra migración solo si NOVIT lo adopta al cerrar #111.
  token_acceso_tipo: ['invitacion', 'recuperacion'],
};

/**
 * Valores de enum que el documento trae con notas pegadas al valor (#51). La corrección quita la
 * nota y deja el valor; estas cuatro se fijan aquí para que la etapa que cree cada enum use
 * exactamente estos valores.
 */
export const ENUMS_CORREGIDOS: Readonly<Record<string, readonly string[]>> = {
  empresa_origen: ['manual', 'emifast', 'lead'],
  resena_estado: ['publicada', 'oculta'],
  inclusion_estado: ['no_aplica', 'pendiente', 'enviada_emifast', 'incluido', 'descartado'],
  scorm_version: ['1.2', '2004'],
};

export interface CampoEspecificado {
  nombre: string;
  tipo: string;
  nulo: boolean;
}

export interface TablaEspecificada {
  nombre: string;
  borradoLogico: boolean;
  campos: CampoEspecificado[];
}

const celdas = (linea: string): string[] =>
  linea
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim());

/** Tablas de `03-modelo-de-datos.md`, sección 4. */
export function tablasDelModelo(): Map<string, TablaEspecificada> {
  const texto = leerEspecificacion('03-modelo-de-datos.md');
  const tablas = new Map<string, TablaEspecificada>();
  let actual: TablaEspecificada | undefined;
  for (const linea of texto.split('\n')) {
    const cabecera = /^#### `([a-z_0-9]+)`/.exec(linea);
    if (cabecera?.[1] !== undefined) {
      actual = { nombre: cabecera[1], borradoLogico: false, campos: [] };
      tablas.set(actual.nombre, actual);
      continue;
    }
    if (linea.startsWith('## ') || linea.startsWith('### ')) {
      actual = undefined;
      continue;
    }
    if (actual === undefined) continue;
    if (linea.includes('· borrado lógico')) actual.borradoLogico = true;
    if (linea.startsWith('| `')) {
      const [campo = '', tipo = '', , nulo = ''] = celdas(linea);
      actual.campos.push({ nombre: campo.replaceAll('`', ''), tipo, nulo: nulo === 'S' });
    }
  }
  return tablas;
}

/** Enums de `05-enums-y-catalogos.md` tal como están escritos (sin corregir). */
export function enumsDelDocumento(): Map<string, string[]> {
  const texto = leerEspecificacion('05-enums-y-catalogos.md');
  const enums = new Map<string, string[]>();
  let actual: string[] | undefined;
  for (const linea of texto.split('\n')) {
    const cabecera = /^### `([a-z_0-9]+)`/.exec(linea);
    if (cabecera?.[1] !== undefined) {
      actual = [];
      enums.set(cabecera[1], actual);
      continue;
    }
    if (linea.startsWith('## ')) actual = undefined;
    if (actual !== undefined && linea.startsWith('| `')) {
      actual.push((celdas(linea)[0] ?? '').replaceAll('`', ''));
    }
  }
  return enums;
}

/** Quita la nota que el documento pega a algunos valores: «lead (RN-INT-12)» → «lead». */
export const corregirValor = (valor: string): string => valor.replace(/\s*\(.*\)$/, '');

export interface PermisoEspecificado {
  clave: string;
  roles: string[];
}

const ROLES_MATRIZ = [
  'trabajador',
  'supervisor',
  'admin_empresa',
  'admin_aseguradora',
  'superadmin',
] as const;

/** Matriz de permisos por rol de `05-enums-y-catalogos.md`, sección 4 (decisión #58). */
export function matrizDePermisos(): PermisoEspecificado[] {
  const texto = leerEspecificacion('05-enums-y-catalogos.md');
  const seccion = texto.slice(texto.indexOf('## 4. Permisos por rol'));
  return seccion
    .split('\n')
    .filter((l) => l.startsWith('| `'))
    .map((l) => {
      const [clave = '', ...alcances] = celdas(l);
      return {
        clave: clave.replaceAll('`', ''),
        roles: ROLES_MATRIZ.filter((_, i) => alcances[i] !== '—'),
      };
    });
}

export interface CampoPrisma {
  nombre: string;
  tipo: string;
  nulo: boolean;
}

export interface EsquemaPrisma {
  /** Tabla → campos escalares, con el tipo traducido a la notación de la especificación. */
  tablas: Map<string, CampoPrisma[]>;
  /** Nombre del enum en la base → valores en la base. */
  enums: Map<string, string[]>;
}

const bloques = (texto: string, palabra: 'model' | 'enum') =>
  [...texto.matchAll(new RegExp(`^${palabra} (\\w+) \\{\\n([\\s\\S]*?)^\\}`, 'gm'))].map((m) => ({
    nombre: m[1] ?? '',
    cuerpo: m[2] ?? '',
  }));

const mapeo = (cuerpo: string, nombre: string): string =>
  /@@map\("([^"]+)"\)/.exec(cuerpo)?.[1] ?? nombre;

/** Lee `schema.prisma` y traduce cada campo a la notación de tipos de `03-modelo-de-datos.md`. */
export function esquemaPrisma(): EsquemaPrisma {
  const texto = leerEsquemaPrisma();
  const enumsPrisma = new Map<string, string>();
  const enums = new Map<string, string[]>();
  for (const { nombre, cuerpo } of bloques(texto, 'enum')) {
    const enBase = mapeo(cuerpo, nombre);
    enumsPrisma.set(nombre, enBase);
    const valores = cuerpo
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^\w/.test(l))
      .map((l) => /@map\("([^"]+)"\)/.exec(l)?.[1] ?? l.split(/\s/)[0] ?? '');
    enums.set(enBase, valores);
  }

  const tablas = new Map<string, CampoPrisma[]>();
  for (const { nombre, cuerpo } of bloques(texto, 'model')) {
    const campos: CampoPrisma[] = [];
    for (const linea of cuerpo.split('\n')) {
      const m = /^\s+(\w+)\s+(\w+)(\?|\[\])?(.*)$/.exec(linea);
      if (m === null) continue;
      const [, campo = '', base = '', marca, resto = ''] = m;
      if (marca === '[]') continue;
      const nativo = /@db\.(\w+)(?:\(([^)]*)\))?/.exec(resto);
      const tipoNativo = nativo?.[1];
      const args = (nativo?.[2] ?? '').replaceAll(' ', '');
      let tipo: string | undefined;
      const enumBase = enumsPrisma.get(base);
      if (enumBase !== undefined) tipo = `enum ${enumBase}`;
      else if (base === 'String')
        tipo =
          tipoNativo === 'Uuid'
            ? 'UUID'
            : tipoNativo === 'VarChar'
              ? `VARCHAR(${args})`
              : tipoNativo === 'Char'
                ? `CHAR(${args})`
                : tipoNativo === 'Inet'
                  ? 'INET'
                  : 'TEXT';
      else if (base === 'Boolean') tipo = 'BOOLEAN';
      else if (base === 'Int') tipo = tipoNativo === 'SmallInt' ? 'SMALLINT' : 'INTEGER';
      else if (base === 'BigInt') tipo = 'BIGINT';
      else if (base === 'DateTime') tipo = tipoNativo === 'Date' ? 'DATE' : 'TIMESTAMPTZ';
      else if (base === 'Json') tipo = 'JSONB';
      else if (base === 'Bytes') tipo = 'BYTEA';
      else if (base === 'Decimal') tipo = `NUMERIC(${args})`;
      // Otro tipo = campo de relación (modelo), no es columna.
      if (tipo === undefined) continue;
      campos.push({ nombre: campo, tipo, nulo: marca === '?' });
    }
    tablas.set(mapeo(cuerpo, nombre), campos);
  }
  return { tablas, enums };
}
