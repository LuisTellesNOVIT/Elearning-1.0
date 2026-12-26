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
 * Tablas de la etapa 1 · Aprender (#164): catálogo y contenido (4.2), matrícula y progreso (4.4) y
 * banco de preguntas y evaluación (4.5).
 */
export const TABLAS_ETAPA_1 = [
  'categoria',
  'curso',
  'modulo',
  'leccion',
  'leccion_material',
  'recurso',
  'subtitulo',
  'paquete_scorm',
  'matricula',
  'progreso_leccion',
  'scorm_ejecucion',
  'nota_personal',
  'resena_curso',
  'banco_preguntas',
  'pregunta',
  'alternativa',
  'importacion_banco',
  'importacion_fila',
  'evaluacion',
  'intento',
  'respuesta_intento',
] as const;

/**
 * Tablas de la etapa 2 · Certificar (#192): calificaciones y certificación (4.6), notificaciones
 * (4.10, sin automatizacion, que es de HU-A08 en la etapa 3) y reportes (4.11).
 */
export const TABLAS_ETAPA_2 = [
  'certificado',
  'recertificacion',
  'exportacion',
  'plantilla_mensaje',
  'notificacion',
  'envio_mensaje',
  'reporte_programado',
  'ejecucion_reporte',
] as const;

/**
 * Tablas de la etapa 3 · Integrar y operar (#223): rutas (4.3), encuestas (4.7), automatizacion
 * (4.10), activación de trabajadores (4.13) y Emifast (4.14).
 */
export const TABLAS_ETAPA_3 = [
  'ruta',
  'ruta_curso',
  'ruta_asignacion',
  'categoria_evaluacion',
  'encuesta',
  'pregunta_encuesta',
  'envio_encuesta',
  'respuesta_encuesta',
  'respuesta_item',
  'automatizacion',
  'poliza_sctr',
  'planilla_trabajador',
  'enlace_activacion',
  'activacion',
  'solicitud_acceso',
  'verificacion_correo',
  'charla',
  'charla_asistente',
  'sello_cumplimiento',
  'sincronizacion_emifast',
  'sincronizacion_error',
  'lote_emifast',
] as const;

/**
 * Tablas de la etapa 4 · Comunidad y consola (#262): comunidades (4.8), logros (4.9), leads (4.12) y el
 * pedido de cambio de correo (4.1, P-155 #319).
 */
export const TABLAS_ETAPA_4 = [
  'comunidad',
  'miembro_comunidad',
  'publicacion',
  'comentario',
  'reaccion',
  'voto_encuesta',
  'asistencia_evento',
  'lectura_anuncio',
  'reporte_contenido',
  'insignia',
  'insignia_usuario',
  'registro_puntos',
  'lead',
  'lead_nota',
  'cambio_correo',
] as const;

/** T-135 (#562): plantillas de correo por rol (4.10; RN-NOT-08 y RN-NOT-09). */
export const TABLAS_T135 = ['plantilla_ajuste'] as const;

/** T-160 (#601): repaso configurable después de aprobar (4.5; RN-RPS-01 a RN-RPS-07). */
export const TABLAS_T160 = ['repaso_config', 'repaso'] as const;

/** T-170 (#621): práctica en el puesto (4.5; RN-PRA-01 a RN-PRA-10). */
export const TABLAS_T170 = ['practica_config', 'practica'] as const;

/** Tablas que crean las migraciones hasta hoy (etapas 0 a 4, T-135, T-160 y T-170). */
export const TABLAS_MIGRADAS = [
  ...TABLAS_ETAPA_0,
  ...TABLAS_ETAPA_1,
  ...TABLAS_ETAPA_2,
  ...TABLAS_ETAPA_3,
  ...TABLAS_ETAPA_4,
  ...TABLAS_T135,
  ...TABLAS_T160,
  ...TABLAS_T170,
] as const;

/**
 * Lo que la especificación ya trae y llega con una migración posterior a la de la etapa 0. Las pruebas
 * de conformidad descuentan solo esto; cualquier otra diferencia entre el documento y el esquema falla.
 * Cuando llegue la migración de cada decisión, se borra su entrada.
 */
export const ENUMS_PENDIENTES_DE_MIGRACION: Readonly<Record<string, readonly string[]>> = {
  // Vacío desde la etapa 3 (#223): token_acceso_tipo.solicitud_aprobada (decisión #111) ya migró.
};

/**
 * Valores que el esquema ya tiene y el documento todavía no: propuestas de preguntas funcionales que
 * la migración de la etapa 2 aplica mientras NOVIT responde (#192). Si NOVIT elige otra cosa, se
 * ajustan con otra migración; cuando el documento los traiga, se borra su entrada.
 */
export const ENUMS_PROPUESTOS_PENDIENTES: Readonly<Record<string, readonly string[]>> = {
  // P-104 (#202): envíos en cola de una integración desactivada (RN-INT-04).
  envio_estado: ['cancelado'],
  // P-101 (#199): Excel del reporte de avance.
  exportacion_tipo: ['reporte_avance_xlsx'],
};

/** Roles de la matriz de permisos (05, sección 4) que llegan con una migración posterior. */
export const PERMISOS_PENDIENTES_DE_MIGRACION: Readonly<Record<string, readonly string[]>> = {
  // Ninguno: el trabajador moderador (decisión #113) llegó con HU-T09 (#87).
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
      // Lista escalar (p. ej. UUID[]): en la especificación es NOT NULL (respuesta_intento).
      if (marca === '[]') tipo = `${tipo}[]`;
      campos.push({ nombre: campo, tipo, nulo: marca === '?' });
    }
    tablas.set(mapeo(cuerpo, nombre), campos);
  }
  return { tablas, enums };
}
