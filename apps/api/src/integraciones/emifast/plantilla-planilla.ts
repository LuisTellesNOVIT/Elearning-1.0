import {
  claveNombre,
  type ErrorFilaEmifast,
  fechaIsoValida,
  MENSAJES_FILA,
  normalizarCorreo,
  validarFilaEmifast,
} from '@novit/reglas';
import ExcelJS from 'exceljs';
import { tipoDocumento } from '../../usuarios/importaciones.service.js';
import { normalizarTitulo, textoCelda } from '../../usuarios/plantilla-usuarios.js';
import { celularDeEmifast } from './planilla-emifast.js';

/**
 * Plantilla oficial «cliente y usuarios» (T-167 #614, RN-INT-21): el respaldo de Emifast. Un .xlsx por
 * cliente, con la hoja «Cliente» (los datos de RN-INT-10) y la hoja «Usuarios» (los de RN-INT-11). Este
 * archivo genera la plantilla vacía, el ejemplo lleno y el Excel de errores, y convierte lo que llega en
 * los mismos cuerpos JSON que envía Emifast.
 */
export const HOJAS_PLANILLA = {
  instrucciones: 'Instrucciones',
  empresa: 'Cliente',
  usuarios: 'Usuarios',
} as const;

/** RN-INT-21: hasta 5,000 usuarios por archivo. */
export const MAXIMO_USUARIOS = 5000;

/** RUC del ejemplo que se descarga: su dígito verificador es válido, pero no es de ninguna empresa. */
export const RUC_EJEMPLO = '20999123458';

export const MENSAJES_PLANILLA = Object.freeze({
  noEsPlantilla:
    'El archivo no usa la plantilla de cliente y usuarios. Descárgala y vuelve a intentarlo.',
  vacia: 'La plantilla está vacía. Completa las hojas Cliente y Usuarios.',
  sinUsuarios: 'La hoja Usuarios no tiene filas para cargar.',
  demasiados: 'La plantilla admite hasta 5,000 usuarios por archivo.',
  ejemplo:
    'Este es el archivo de ejemplo y no se puede cargar. Descarga la plantilla vacía y complétala con los datos de tu cliente.',
  sinFilasValidas:
    'Ningún usuario se puede cargar. Corrige las filas con error y vuelve a subirlo.',
  tipo: 'Escribe DNI, CE o Pasaporte.',
  nivel: 'Elige Operativo, Supervisión, Jefatura o Gerencia.',
  fecha: 'Escribe la fecha como día/mes/año. Por ejemplo, 15/01/2027.',
  repetido: 'El documento se repite en el archivo.',
  rubro: 'Elige Minería, Construcción, Industria, Servicios u Otro.',
  vigencia:
    'Escribe las dos fechas de la vigencia como día/mes/año. La fecha final va después de la inicial.',
  correoInvalido: 'El correo no es válido: el usuario entra sin correo y se activa con el QR.',
});

type ClaveCliente =
  | 'ruc'
  | 'razon_social'
  | 'rubro'
  | 'poliza'
  | 'vigencia_desde'
  | 'vigencia_hasta'
  | 'emitida_en'
  | 'sedes'
  | 'admin_tipo_documento'
  | 'admin_nro_documento'
  | 'admin_nombres'
  | 'admin_apellido_paterno'
  | 'admin_apellido_materno'
  | 'admin_correo'
  | 'admin_celular';

interface CampoCliente {
  clave: ClaveCliente;
  etiqueta: string;
  obligatorio: boolean;
  ayuda: string;
}

const RUBROS = ['Minería', 'Construcción', 'Industria', 'Servicios', 'Otro'] as const;
const TIPOS = ['DNI', 'CE', 'Pasaporte'] as const;
const NIVELES = ['Operativo', 'Supervisión', 'Jefatura', 'Gerencia'] as const;

export const CAMPOS_CLIENTE: readonly CampoCliente[] = [
  { clave: 'ruc', etiqueta: 'RUC', obligatorio: true, ayuda: '11 dígitos.' },
  {
    clave: 'razon_social',
    etiqueta: 'Razón social',
    obligatorio: true,
    ayuda: 'El nombre de la empresa, como figura en la póliza.',
  },
  { clave: 'rubro', etiqueta: 'Rubro', obligatorio: true, ayuda: 'Elige uno de la lista.' },
  {
    clave: 'poliza',
    etiqueta: 'Número de póliza SCTR',
    obligatorio: true,
    ayuda: 'Tal como figura en la póliza.',
  },
  {
    clave: 'vigencia_desde',
    etiqueta: 'Vigencia desde',
    obligatorio: true,
    ayuda: 'Día/mes/año. Por ejemplo, 01/01/2027.',
  },
  {
    clave: 'vigencia_hasta',
    etiqueta: 'Vigencia hasta',
    obligatorio: true,
    ayuda: 'Día/mes/año. Por ejemplo, 31/12/2027.',
  },
  {
    clave: 'emitida_en',
    etiqueta: 'Póliza emitida el',
    obligatorio: false,
    ayuda: 'Opcional. Día/mes/año.',
  },
  {
    clave: 'sedes',
    etiqueta: 'Sedes',
    obligatorio: false,
    ayuda: 'Opcional. Separa cada sede con punto y coma: Planta Lima; Planta Callao.',
  },
  {
    clave: 'admin_tipo_documento',
    etiqueta: 'Admin: tipo de documento',
    obligatorio: false,
    ayuda: 'Opcional. El admin es quien verá el avance de la empresa.',
  },
  {
    clave: 'admin_nro_documento',
    etiqueta: 'Admin: número de documento',
    obligatorio: false,
    ayuda: 'Si llenas al admin, completa también sus nombres, apellido y correo.',
  },
  { clave: 'admin_nombres', etiqueta: 'Admin: nombres', obligatorio: false, ayuda: '' },
  {
    clave: 'admin_apellido_paterno',
    etiqueta: 'Admin: apellido paterno',
    obligatorio: false,
    ayuda: '',
  },
  {
    clave: 'admin_apellido_materno',
    etiqueta: 'Admin: apellido materno',
    obligatorio: false,
    ayuda: '',
  },
  {
    clave: 'admin_correo',
    etiqueta: 'Admin: correo',
    obligatorio: false,
    ayuda: 'Aquí le llega la invitación para crear su cuenta.',
  },
  { clave: 'admin_celular', etiqueta: 'Admin: celular', obligatorio: false, ayuda: '9 dígitos.' },
];

type ClaveUsuario =
  | 'tipo_documento'
  | 'nro_documento'
  | 'nombres'
  | 'apellido_paterno'
  | 'apellido_materno'
  | 'correo'
  | 'celular'
  | 'sede'
  | 'puesto'
  | 'nivel'
  | 'fecha_alta';

export const COLUMNAS_USUARIOS: readonly {
  clave: ClaveUsuario;
  titulo: string;
  obligatorio: boolean;
}[] = [
  { clave: 'tipo_documento', titulo: 'Tipo de documento', obligatorio: true },
  { clave: 'nro_documento', titulo: 'Número de documento', obligatorio: true },
  { clave: 'nombres', titulo: 'Nombres', obligatorio: true },
  { clave: 'apellido_paterno', titulo: 'Apellido paterno', obligatorio: true },
  { clave: 'apellido_materno', titulo: 'Apellido materno', obligatorio: false },
  { clave: 'correo', titulo: 'Correo', obligatorio: false },
  { clave: 'celular', titulo: 'Celular', obligatorio: false },
  { clave: 'sede', titulo: 'Sede', obligatorio: false },
  { clave: 'puesto', titulo: 'Puesto', obligatorio: false },
  { clave: 'nivel', titulo: 'Nivel', obligatorio: false },
  { clave: 'fecha_alta', titulo: 'Fecha de alta', obligatorio: false },
];

const INSTRUCCIONES = [
  'Cargar un cliente y sus usuarios · Escuela de Prevención',
  '',
  'Usa este archivo cuando los datos no lleguen desde Emifast. Un archivo por cliente.',
  '',
  '1. Llena la hoja «Cliente» con los datos de la empresa y de su póliza SCTR.',
  '2. Llena la hoja «Usuarios»: una fila por persona, hasta 5,000.',
  '3. Lo que tiene asterisco (*) es obligatorio. Lo demás puede quedar vacío.',
  '4. Guarda el archivo y súbelo en la consola, en Activación, «Cargar por Excel».',
  '5. Antes de guardar verás un resumen. Nada se guarda ni se envía hasta que confirmes.',
  '',
  'Cómo llenar cada dato',
  '• Tipo de documento: DNI, CE o Pasaporte.',
  '• Número de documento: DNI de 8 dígitos, con sus ceros a la izquierda. CE de 9 a 12 y pasaporte de 6 a 12 letras o números.',
  '• Correo: si lo pones, la persona recibe una invitación. Sin correo, se activa con el QR de su empresa.',
  '• Sede y puesto: si no existen, se crean.',
  '• Nivel: Operativo, Supervisión, Jefatura o Gerencia. Vacío es Operativo.',
  '• Fechas: día/mes/año. Por ejemplo, 15/01/2027.',
  '',
  'Qué pasa al cargar',
  '• Si el cliente o la persona ya existen, se actualizan. No se repiten.',
  '• No se da de baja a nadie, aunque no esté en el archivo.',
  '• Las filas con error no detienen a las demás: las descargas en un Excel, las corriges y lo vuelves a subir.',
  '• No cambies los nombres de las hojas ni los títulos.',
];

const CLIENTE_EJEMPLO: Record<ClaveCliente, string> = {
  ruc: RUC_EJEMPLO,
  razon_social: 'Empresa de Ejemplo S.A.C.',
  rubro: 'Construcción',
  poliza: 'SCTR-EJEMPLO-0001',
  vigencia_desde: '01/01/2027',
  vigencia_hasta: '31/12/2027',
  emitida_en: '28/12/2026',
  sedes: 'Planta Lima; Obra Callao',
  admin_tipo_documento: 'DNI',
  admin_nro_documento: '00000010',
  admin_nombres: 'Elena',
  admin_apellido_paterno: 'Ejemplo',
  admin_apellido_materno: 'Soto',
  admin_correo: 'elena.ejemplo@example.com',
  admin_celular: '900000010',
};

const USUARIOS_EJEMPLO: readonly Partial<Record<ClaveUsuario, string>>[] = [
  // Lo mínimo: documento, nombres y apellido paterno.
  { tipo_documento: 'DNI', nro_documento: '00000011', nombres: 'Rosa', apellido_paterno: 'Prueba' },
  {
    tipo_documento: 'DNI',
    nro_documento: '00000012',
    nombres: 'Juan Carlos',
    apellido_paterno: 'Ficticio',
    apellido_materno: 'Rojas',
    correo: 'juan.ficticio@example.com',
  },
  {
    tipo_documento: 'CE',
    nro_documento: '000000013',
    nombres: 'María José',
    apellido_paterno: 'Muestra',
    celular: '900000013',
  },
  {
    tipo_documento: 'DNI',
    nro_documento: '00000014',
    nombres: 'Pedro',
    apellido_paterno: 'Modelo',
    apellido_materno: 'Díaz',
    sede: 'Planta Lima',
    puesto: 'Operario de almacén',
    nivel: 'Operativo',
    fecha_alta: '15/01/2027',
  },
  {
    tipo_documento: 'Pasaporte',
    nro_documento: 'AB000015',
    nombres: 'Lucía',
    apellido_paterno: 'Simulada',
    correo: 'lucia.simulada@example.com',
    celular: '900000015',
    sede: 'Obra Callao',
    puesto: 'Jefa de obra',
    nivel: 'Jefatura',
    fecha_alta: '15/01/2027',
  },
];

// ── Generar ──────────────────────────────────────────────────────────────────

const AZUL = 'FF0B3A66';
const CELESTE = 'FFE8F1FA';
const VALIDACIONES = MAXIMO_USUARIOS + 1;

interface RangoValidaciones {
  add(rango: string, validacion: ExcelJS.DataValidation): void;
}

const lista = (valores: readonly string[]): ExcelJS.DataValidation => ({
  type: 'list',
  allowBlank: true,
  formulae: [`"${valores.join(',')}"`],
  showErrorMessage: true,
  errorTitle: 'Elige de la lista',
  error: `Elige uno de estos valores: ${valores.join(', ')}.`,
});

function encabezado(fila: ExcelJS.Row): void {
  fila.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  fila.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
  });
}

interface ContenidoPlanilla {
  datosCliente: Partial<Record<ClaveCliente, string>>;
  usuarios: readonly Partial<Record<ClaveUsuario, string>>[];
  /** Solo en el Excel de errores: fila original y motivo de cada usuario. */
  errores?: readonly { fila: number; motivo: string }[];
}

/**
 * Todas las celdas se escriben como texto con formato «@»: conservan los ceros a la izquierda y un
 * valor que empieza con «=» queda como texto, nunca como fórmula.
 */
async function generarLibro(c: ContenidoPlanilla): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'NOVIT Learning';

  const instrucciones = libro.addWorksheet(HOJAS_PLANILLA.instrucciones);
  instrucciones.getColumn(1).width = 110;
  for (const linea of INSTRUCCIONES) instrucciones.addRow([linea]);
  instrucciones.getColumn(1).alignment = { wrapText: true, vertical: 'top' };
  INSTRUCCIONES.forEach((linea, i) => {
    if (i === 0) instrucciones.getRow(1).font = { bold: true, size: 14, color: { argb: AZUL } };
    else if (/^(Cómo|Qué)/.test(linea)) instrucciones.getRow(i + 1).font = { bold: true };
  });

  const cliente = libro.addWorksheet(HOJAS_PLANILLA.empresa, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  [32, 42, 70].forEach((ancho, i) => {
    cliente.getColumn(i + 1).width = ancho;
  });
  cliente.getColumn(2).numFmt = '@';
  encabezado(cliente.addRow(['Dato', 'Escribe aquí', 'Cómo llenarlo']));
  for (const campo of CAMPOS_CLIENTE) {
    const fila = cliente.addRow([
      `${campo.etiqueta}${campo.obligatorio ? ' *' : ''}`,
      c.datosCliente[campo.clave] ?? '',
      campo.ayuda,
    ]);
    fila.getCell(1).font = { bold: campo.obligatorio };
    const valor = fila.getCell(2);
    valor.numFmt = '@';
    valor.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CELESTE } };
    valor.border = { bottom: { style: 'thin', color: { argb: 'FFB9CCE0' } } };
    fila.getCell(3).font = { italic: true, color: { argb: 'FF4D6178' } };
    if (campo.clave === 'rubro') valor.dataValidation = lista(RUBROS);
    if (campo.clave === 'admin_tipo_documento') valor.dataValidation = lista(TIPOS);
  }

  const usuarios = libro.addWorksheet(HOJAS_PLANILLA.usuarios, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const titulos = COLUMNAS_USUARIOS.map((x) => `${x.titulo}${x.obligatorio ? ' *' : ''}`);
  COLUMNAS_USUARIOS.forEach((x, i) => {
    const columna = usuarios.getColumn(i + 1);
    columna.width = x.clave === 'correo' ? 30 : Math.max(16, x.titulo.length + 5);
    columna.numFmt = '@';
  });
  const conErrores = c.errores !== undefined;
  encabezado(usuarios.addRow([...titulos, ...(conErrores ? ['Fila', 'Motivo'] : [])]));
  if (conErrores) usuarios.getColumn(COLUMNAS_USUARIOS.length + 2).width = 80;
  c.usuarios.forEach((u, i) => {
    const e = c.errores?.[i];
    usuarios.addRow([
      ...COLUMNAS_USUARIOS.map((x) => u[x.clave] ?? ''),
      ...(e === undefined ? [] : [String(e.fila), e.motivo]),
    ]);
  });
  const { dataValidations } = usuarios as unknown as { dataValidations: RangoValidaciones };
  dataValidations.add(`A2:A${String(VALIDACIONES)}`, lista(TIPOS));
  dataValidations.add(`J2:J${String(VALIDACIONES)}`, lista(NIVELES));
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Plantilla vacía, lista para llenar (la web la publica en /plantillas). */
export const generarPlantillaPlanilla = (): Promise<Buffer> =>
  generarLibro({ datosCliente: {}, usuarios: [] });

/** El mismo formato, lleno con un cliente y cinco personas ficticias. */
export const generarEjemploPlanilla = (): Promise<Buffer> =>
  generarLibro({ datosCliente: CLIENTE_EJEMPLO, usuarios: USUARIOS_EJEMPLO });

/** Un .xlsx con esos datos (Excel de errores y pruebas). */
export const generarPlanilla = generarLibro;

// ── Leer ─────────────────────────────────────────────────────────────────────

export type FilaPlanilla = Record<ClaveUsuario, string> & { fila: number };

export interface PlanillaLeida {
  datosCliente: Record<ClaveCliente, string>;
  usuarios: FilaPlanilla[];
}

/** Texto de la celda; una fecha de Excel sale como dd/mm/aaaa, igual que si la escribieran. */
function valorCelda(celda: ExcelJS.Cell): string {
  const v = celda.value;
  const fecha =
    v instanceof Date
      ? v
      : typeof v === 'object' && v !== null && 'result' in v && v.result instanceof Date
        ? v.result
        : null;
  if (fecha === null) return textoCelda(celda);
  if (Number.isNaN(fecha.getTime())) return '';
  const [a, m, d] = fecha.toISOString().slice(0, 10).split('-');
  return `${d ?? ''}/${m ?? ''}/${a ?? ''}`;
}

/**
 * Lee la plantilla. Rechaza el archivo completo si no es la oficial, si está vacío, si no trae
 * usuarios o si pasa de 5,000 (RN-INT-21).
 */
export async function leerPlanilla(
  contenido: Uint8Array,
): Promise<{ ok: true; planilla: PlanillaLeida } | { ok: false; mensaje: string }> {
  const noEsPlantilla = { ok: false as const, mensaje: MENSAJES_PLANILLA.noEsPlantilla };
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(Buffer.from(contenido) as unknown as ArrayBuffer);
  } catch {
    return noEsPlantilla;
  }
  const hojaCliente = libro.getWorksheet(HOJAS_PLANILLA.empresa);
  const hojaUsuarios = libro.getWorksheet(HOJAS_PLANILLA.usuarios);
  if (hojaCliente === undefined || hojaUsuarios === undefined) return noEsPlantilla;
  const titulosOk = COLUMNAS_USUARIOS.every(
    (c, i) =>
      normalizarTitulo(textoCelda(hojaUsuarios.getCell(1, i + 1))) === normalizarTitulo(c.titulo),
  );
  const etiquetasOk = CAMPOS_CLIENTE.every(
    (c, i) =>
      normalizarTitulo(textoCelda(hojaCliente.getCell(i + 2, 1))) === normalizarTitulo(c.etiqueta),
  );
  if (!titulosOk || !etiquetasOk) return noEsPlantilla;

  const cliente = Object.fromEntries(
    CAMPOS_CLIENTE.map((c, i) => [c.clave, valorCelda(hojaCliente.getCell(i + 2, 2))]),
  ) as Record<ClaveCliente, string>;
  const usuarios: FilaPlanilla[] = [];
  // eachRow solo recorre las filas con datos: un formato aplicado a toda la hoja no la alarga.
  hojaUsuarios.eachRow({ includeEmpty: false }, (fila, n) => {
    if (n === 1 || usuarios.length > MAXIMO_USUARIOS) return;
    const registro = { fila: n } as FilaPlanilla;
    COLUMNAS_USUARIOS.forEach((c, i) => {
      registro[c.clave] = valorCelda(fila.getCell(i + 1));
    });
    if (COLUMNAS_USUARIOS.some((c) => registro[c.clave] !== '')) usuarios.push(registro);
  });
  if (usuarios.length > MAXIMO_USUARIOS) {
    return { ok: false, mensaje: MENSAJES_PLANILLA.demasiados };
  }
  if (usuarios.length === 0) {
    const vacia = Object.values(cliente).every((v) => v === '');
    return {
      ok: false,
      mensaje: vacia ? MENSAJES_PLANILLA.vacia : MENSAJES_PLANILLA.sinUsuarios,
    };
  }
  return { ok: true, planilla: { datosCliente: cliente, usuarios } };
}

// ── Convertir en los cuerpos de Emifast ──────────────────────────────────────

/** «15/01/2027», «15-1-2027» o «2027-01-15» → «2027-01-15»; null si no es una fecha. */
export function fechaDePlanilla(texto: string): string | null {
  const t = texto.trim();
  if (fechaIsoValida(t)) return t;
  // Una fecha pegada en una celda con formato de texto llega como su número de serie de Excel.
  if (/^\d{5}$/.test(t)) {
    return new Date(Date.UTC(1899, 11, 30) + Number(t) * 86_400_000).toISOString().slice(0, 10);
  }
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m === null) return null;
  const iso = `${m[3] ?? ''}-${(m[2] ?? '').padStart(2, '0')}-${(m[1] ?? '').padStart(2, '0')}`;
  return fechaIsoValida(iso) ? iso : null;
}

const sinVacios = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null));

/** Cuerpo del PUT /emifast/empresas/{ruc} (07 §17) con los datos de la hoja Cliente. */
export function cuerpoEmpresaDe(c: PlanillaLeida['datosCliente']): {
  ruc: string;
  cuerpo: Record<string, unknown>;
  /** ¿Llenó algún dato del admin? */
  conAdmin: boolean;
} {
  const admin = sinVacios({
    nro_documento: c.admin_nro_documento,
    nombres: c.admin_nombres,
    apellido_paterno: c.admin_apellido_paterno,
    apellido_materno: c.admin_apellido_materno,
    email: c.admin_correo,
    celular: c.admin_celular,
  });
  const conAdmin = Object.keys(admin).length > 0;
  const rubro = claveNombre(c.rubro);
  return {
    ruc: c.ruc,
    cuerpo: {
      razon_social: c.razon_social,
      rubro,
      poliza_sctr: sinVacios({
        numero: c.poliza,
        vigencia_desde: fechaDePlanilla(c.vigencia_desde),
        vigencia_hasta: fechaDePlanilla(c.vigencia_hasta),
        emitida_en: fechaDePlanilla(c.emitida_en),
      }),
      ...(conAdmin
        ? {
            admin: {
              ...admin,
              tipo_documento:
                c.admin_tipo_documento === ''
                  ? 'dni'
                  : (tipoDocumento(c.admin_tipo_documento) ?? c.admin_tipo_documento),
            },
          }
        : {}),
      sedes: c.sedes
        .split(/[;\n]/)
        .map((s) => s.trim())
        .filter((s) => s !== ''),
    },
    conAdmin,
  };
}

export interface FilaValida {
  fila: number;
  tipo_documento: string;
  nro_documento: string;
  conCorreo: boolean;
  /** La fila tal como la enviaría Emifast en «trabajadores». */
  cuerpo: Record<string, unknown>;
}

export interface FilaObservada {
  fila: number;
  nro_documento: string;
  mensaje: string;
}

/**
 * Filas de la hoja Usuarios en el formato de Emifast. Las que no cumplen `validarFilaEmifast` (la regla
 * del lote, RN-INT-15) o traen un valor que no es de la lista se rechazan aquí y no se envían. Los
 * `avisos` son de filas que sí entran, sin ese dato.
 */
export function filasDePlanilla(usuarios: readonly FilaPlanilla[]): {
  validas: FilaValida[];
  rechazadas: FilaObservada[];
  avisos: FilaObservada[];
} {
  const validas: FilaValida[] = [];
  const rechazadas: FilaObservada[] = [];
  const avisos: FilaObservada[] = [];
  const vistos = new Set<string>();
  for (const u of usuarios) {
    const motivos: string[] = [];
    const tipo = tipoDocumento(u.tipo_documento);
    const nivel = claveNombre(u.nivel);
    const fecha = fechaDePlanilla(u.fecha_alta);
    const cuerpo = sinVacios({
      tipo_documento: tipo,
      nro_documento: u.nro_documento,
      nombres: u.nombres,
      apellido_paterno: u.apellido_paterno,
      apellido_materno: u.apellido_materno,
      email: u.correo,
      celular: u.celular,
      sede: u.sede,
      puesto: u.puesto,
      nivel,
      fecha_alta: fecha,
    });
    const v = validarFilaEmifast(cuerpo);
    if (tipo === null) motivos.push(MENSAJES_PLANILLA.tipo);
    if (!v.ok && !(tipo === null && v.error.codigo === 'DOCUMENTO_INVALIDO')) {
      motivos.push(v.error.mensaje);
    }
    if (nivel !== '' && !NIVELES.some((n) => claveNombre(n) === nivel)) {
      motivos.push(MENSAJES_PLANILLA.nivel);
    }
    if (u.fecha_alta !== '' && fecha === null) motivos.push(MENSAJES_PLANILLA.fecha);
    if (v.ok && tipo !== null) {
      const llave = `${tipo}:${v.valor.nro_documento}`;
      if (vistos.has(llave)) motivos.push(MENSAJES_PLANILLA.repetido);
      vistos.add(llave);
    }
    if (!v.ok || tipo === null || motivos.length > 0) {
      rechazadas.push({ fila: u.fila, nro_documento: v.nro_documento, mensaje: motivos.join(' ') });
      continue;
    }
    const correoOk = u.correo !== '' && normalizarCorreo(u.correo).ok;
    const aviso = [
      ...(u.correo !== '' && !correoOk ? [MENSAJES_PLANILLA.correoInvalido] : []),
      ...(u.celular !== '' && celularDeEmifast(u.celular) === null
        ? [MENSAJES_FILA.CELULAR_INVALIDO]
        : []),
    ];
    if (aviso.length > 0) {
      avisos.push({ fila: u.fila, nro_documento: v.nro_documento, mensaje: aviso.join(' ') });
    }
    validas.push({
      fila: u.fila,
      tipo_documento: tipo,
      nro_documento: v.valor.nro_documento,
      conCorreo: correoOk,
      cuerpo,
    });
  }
  return { validas, rechazadas, avisos };
}

/** Errores del lote con los que la persona no quedó cargada; los demás son avisos (RN-INT-15). */
export const noSeCargo = (codigo: ErrorFilaEmifast['codigo']): boolean =>
  ![
    'CORREO_INVALIDO',
    'CORREO_LIMITE',
    'CORREO_DUPLICADO',
    'CELULAR_INVALIDO',
    'CURSO_NO_EXISTE',
  ].includes(codigo);
