import { neutralizarFormula } from '../certificacion/calificaciones.js';
import { MENSAJE_RUC_INVALIDO, rucValido } from '../integraciones/emifast.js';
import { exito, fallo, type Resultado } from '../resultado.js';
import { MENSAJE_CELULAR_INVALIDO } from '../usuarios/celular.js';
import { MENSAJE_CORREO_INVALIDO, normalizarCorreo } from '../usuarios/correo.js';
import {
  ETIQUETAS_RANGO_TRABAJADORES,
  esRangoTrabajadores,
  type RangoTrabajadores,
} from './rango.js';

/**
 * Leads del formulario de FeSeguros (HU-S03 #92; DF §6.3, RN-LEA-01 a RN-LEA-05, 08 `lead.estado`,
 * P-137 #258). Reglas puras que comparten la API y la web.
 */

// ── Estados (05 lead_estado; 08) ───────────────────────────────────────────────

export const ESTADOS_LEAD = ['nuevo', 'en_seguimiento', 'convertido', 'descartado'] as const;
export type EstadoLead = (typeof ESTADOS_LEAD)[number];

export const esEstadoLead = (v: unknown): v is EstadoLead =>
  typeof v === 'string' && (ESTADOS_LEAD as readonly string[]).includes(v);

/** Etiqueta del estado en la bandeja (prototipo: Nuevo, En seguimiento, Convertido, Descartado). */
export const ETIQUETAS_ESTADO_LEAD: Readonly<Record<EstadoLead, string>> = Object.freeze({
  nuevo: 'Nuevo',
  en_seguimiento: 'En seguimiento',
  convertido: 'Convertido',
  descartado: 'Descartado',
});

/** Opciones del filtro de estado (prototipo y CP-LEA-10: «Sin atender» es el estado nuevo). */
export const ETIQUETAS_FILTRO_ESTADO_LEAD: Readonly<Record<EstadoLead, string>> = Object.freeze({
  nuevo: 'Sin atender',
  en_seguimiento: 'En seguimiento',
  convertido: 'Convertidos',
  descartado: 'Descartados',
});

/**
 * 08 · `lead.estado`: nuevo → en_seguimiento, en_seguimiento → convertido, nuevo | en_seguimiento →
 * descartado. Cualquier otra responde 409 TRANSICION_INVALIDA.
 */
export const TRANSICIONES_LEAD: Readonly<Record<EstadoLead, readonly EstadoLead[]>> = Object.freeze(
  {
    nuevo: ['en_seguimiento', 'descartado'],
    en_seguimiento: ['convertido', 'descartado'],
    convertido: [],
    descartado: [],
  },
);

export const MENSAJE_TRANSICION_LEAD = 'El lead no puede pasar a ese estado.';

export function transicionLead(de: EstadoLead, a: EstadoLead): Resultado<EstadoLead> {
  if (!TRANSICIONES_LEAD[de].includes(a)) {
    return fallo({
      regla: 'RN-LEA-03',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJE_TRANSICION_LEAD,
    });
  }
  return exito(a);
}

/** Estados en los que el lead sigue abierto: se puede reasignar el asesor. */
export const leadAbierto = (estado: EstadoLead): boolean =>
  estado === 'nuevo' || estado === 'en_seguimiento';

// ── Mensajes ──────────────────────────────────────────────────────────────────

/** RN-LEA-01 (CP-LEA-01). */
export const MENSAJE_PRIVACIDAD_LEAD = 'Acepta la política de privacidad para continuar.';
/** RN-LEA-01 (P-137 #258, CP-LEA-08): sexto envío de la misma IP en la hora (429 LIMITE). */
export const MENSAJE_LIMITE_LEADS = 'Ya enviaste varias solicitudes. Inténtalo en una hora.';
/** RN-LEA-01: respuesta del formulario. */
export const MENSAJE_LEAD_RECIBIDO = '¡Gracias! Un asesor de FeSeguros te contactará pronto.';
/** RN-LEA-03 (P-137 #258, CP-LEA-05). */
export const MENSAJE_MOTIVO_DESCARTE = 'Indica el motivo del descarte.';

/*
 * Mensajes que la especificación no fija (pregunta funcional de HU-S03 #92): se proponen con el
 * tono de los demás formularios y se confirman con NOVIT.
 */
export const MENSAJE_CAPTCHA_LEAD = 'Confirma que no eres un robot.';
export const MENSAJE_EMPRESA_LEAD = 'Indica el nombre de tu empresa (hasta 150 caracteres).';
export const MENSAJE_CONTACTO_LEAD = 'Indica tu nombre (hasta 100 caracteres).';
export const MENSAJE_CARGO_LEAD = 'El cargo admite hasta 80 caracteres.';
export const MENSAJE_RANGO_LEAD = 'Elige el número de trabajadores.';
export const MENSAJE_MENSAJE_LEAD = 'El mensaje admite hasta 1,000 caracteres.';
export const MENSAJE_NOTA_LEAD = 'Escribe la nota (de 1 a 1,000 caracteres).';
export const MENSAJE_MOTIVO_LARGO = 'El motivo admite hasta 300 caracteres.';
export const MENSAJE_ASESOR_INVALIDO =
  'Elige un admin de aseguradora activo de la misma aseguradora del lead.';
export const MENSAJE_LEAD_CERRADO = 'El lead ya está cerrado: no se puede reasignar.';

// ── Formulario público (RN-LEA-01, RN-LEA-02) ─────────────────────────────────

/** Límite de RN-LEA-01: 5 envíos por IP por hora. */
export const LIMITE_LEADS_POR_IP = { maximo: 5, ventanaMs: 3_600_000 } as const;

export const LARGOS_LEAD = {
  empresa_nombre: 150,
  contacto_nombre: 100,
  cargo: 80,
  mensaje: 1000,
  motivo_descarte: 300,
  nota: 1000,
} as const;

/** Parámetros utm que se guardan (lead.utm). Cada valor, hasta 150 caracteres. */
export const CLAVES_UTM = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
] as const;
const LARGO_UTM = 150;

export interface CampoInvalidoLead {
  campo: string;
  regla: string;
  mensaje: string;
}

export interface LeadPublicoValidado {
  empresa_nombre: string;
  ruc: string | null;
  contacto_nombre: string;
  cargo: string | null;
  email: string;
  /** 9 dígitos, empieza con 9 (sin +51). */
  celular: string;
  rango_trabajadores: RangoTrabajadores;
  mensaje: string | null;
  utm: Record<string, string> | null;
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const textoLargo = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * Celular del lead (RN-LEA-01, RN-USR-04): 9 dígitos que empiezan con 9; admite espacios, guiones y
 * el prefijo +51 (el formulario sugiere «+51 999 000 111»). Se guarda con los 9 dígitos.
 */
export function normalizarCelularLead(v: unknown): Resultado<string> {
  let digitos = typeof v === 'string' ? v.replace(/[\s().-]/g, '') : '';
  if (digitos.startsWith('+51')) digitos = digitos.slice(3);
  else if (/^51\d{9}$/.test(digitos)) digitos = digitos.slice(2);
  if (!/^9\d{8}$/.test(digitos)) {
    return fallo({ regla: 'RN-LEA-01', codigo: 'VALIDACION', mensaje: MENSAJE_CELULAR_INVALIDO });
  }
  return exito(digitos);
}

/** utm de la URL del formulario: solo las claves conocidas, en texto y recortadas. */
export function limpiarUtm(v: unknown): Record<string, string> | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const entrada = v as Record<string, unknown>;
  const salida: Record<string, string> = {};
  for (const clave of CLAVES_UTM) {
    const valor = texto(entrada[clave]).slice(0, LARGO_UTM);
    if (valor !== '') salida[clave] = valor;
  }
  return Object.keys(salida).length === 0 ? null : salida;
}

/**
 * RN-LEA-01 y RN-LEA-02: campos obligatorios (empresa, contacto, correo, celular, rango y la
 * privacidad), cargo, RUC y mensaje opcionales, y los utm. Devuelve todos los errores por campo.
 * El RUC, si viene, se valida con RN-ORG-01 (CP-LEA-03).
 */
export function validarLeadPublico(
  entrada: Readonly<Record<string, unknown>>,
): { ok: true; valor: LeadPublicoValidado } | { ok: false; errores: CampoInvalidoLead[] } {
  const errores: CampoInvalidoLead[] = [];
  const error = (campo: string, regla: string, mensaje: string) => {
    errores.push({ campo, regla, mensaje });
  };

  if (entrada.acepta_privacidad !== true) {
    error('acepta_privacidad', 'RN-LEA-01', MENSAJE_PRIVACIDAD_LEAD);
  }
  const empresa = texto(entrada.empresa_nombre);
  if (empresa.length < 2 || empresa.length > LARGOS_LEAD.empresa_nombre) {
    error('empresa_nombre', 'RN-LEA-01', MENSAJE_EMPRESA_LEAD);
  }
  const contacto = texto(entrada.contacto_nombre);
  if (contacto.length < 2 || contacto.length > LARGOS_LEAD.contacto_nombre) {
    error('contacto_nombre', 'RN-LEA-01', MENSAJE_CONTACTO_LEAD);
  }
  const cargo = texto(entrada.cargo);
  if (cargo.length > LARGOS_LEAD.cargo) error('cargo', 'RN-LEA-01', MENSAJE_CARGO_LEAD);

  let email: string | null = null;
  const correo = normalizarCorreo(textoLargo(entrada.email));
  if (correo.ok) email = correo.valor;
  else error('email', 'RN-LEA-01', MENSAJE_CORREO_INVALIDO);

  const celular = normalizarCelularLead(entrada.celular);
  if (!celular.ok) error('celular', 'RN-LEA-01', celular.error.mensaje);

  const rango = esRangoTrabajadores(entrada.rango_trabajadores) ? entrada.rango_trabajadores : null;
  if (rango === null) error('rango_trabajadores', 'RN-LEA-01', MENSAJE_RANGO_LEAD);

  const ruc = texto(entrada.ruc);
  if (ruc !== '' && !rucValido(ruc)) error('ruc', 'RN-ORG-01', MENSAJE_RUC_INVALIDO);

  const mensaje = textoLargo(entrada.mensaje);
  if (mensaje.length > LARGOS_LEAD.mensaje) error('mensaje', 'RN-LEA-01', MENSAJE_MENSAJE_LEAD);

  if (errores.length > 0 || email === null || !celular.ok || rango === null) {
    return { ok: false, errores };
  }
  return {
    ok: true,
    valor: {
      empresa_nombre: empresa,
      ruc: ruc === '' ? null : ruc,
      contacto_nombre: contacto,
      cargo: cargo === '' ? null : cargo,
      email,
      celular: celular.valor,
      rango_trabajadores: rango,
      mensaje: mensaje === '' ? null : mensaje,
      utm: limpiarUtm(entrada.utm),
    },
  };
}

// ── Bandeja (RN-LEA-03, RN-LEA-05) ─────────────────────────────────────────────

/** RN-LEA-03: el motivo del descarte, de 1 a 300 caracteres. */
export function validarMotivoDescarteLead(v: unknown): Resultado<string> {
  const motivo = textoLargo(v);
  if (motivo === '') {
    return fallo({ regla: 'RN-LEA-03', codigo: 'VALIDACION', mensaje: MENSAJE_MOTIVO_DESCARTE });
  }
  if (motivo.length > LARGOS_LEAD.motivo_descarte) {
    return fallo({ regla: 'RN-LEA-03', codigo: 'VALIDACION', mensaje: MENSAJE_MOTIVO_LARGO });
  }
  return exito(motivo);
}

/** RN-LEA-05 (P-137): las notas del asesor tienen de 1 a 1,000 caracteres. */
export function validarNotaLead(v: unknown): Resultado<string> {
  const nota = textoLargo(v);
  if (nota === '' || nota.length > LARGOS_LEAD.nota) {
    return fallo({ regla: 'RN-LEA-05', codigo: 'VALIDACION', mensaje: MENSAJE_NOTA_LEAD });
  }
  return exito(nota);
}

/** Notas automáticas de cada cambio de estado y de asesor (RN-LEA-05, P-137 #258). */
export const NOTAS_AUTOMATICAS = {
  enSeguimiento: 'Pasó a en seguimiento',
  asesor: (nombre: string) => `Asesor: ${nombre}`,
  descartado: (motivo: string) => `Descartado: ${motivo}`,
  convertido: 'Convertido en empresa',
  conversionDeshecha: 'Se deshizo la conversión: no se pudo enviar la invitación del admin.',
} as const;

/** RN-LEA-05: el botón WhatsApp abre wa.me con el celular del lead (CP-LEA-06: wa.me/51987654321). */
export function enlaceWhatsappLead(celular: string): string {
  const digitos = celular.replace(/\D/g, '');
  const local = digitos.length === 11 && digitos.startsWith('51') ? digitos.slice(2) : digitos;
  return `https://wa.me/51${local}`;
}

/** «987654321» → «+51 987 654 321». */
export function celularVisible(celular: string): string {
  const d = celular.replace(/\D/g, '').replace(/^51(?=9\d{8}$)/, '');
  return /^\d{9}$/.test(d) ? `+51 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : celular;
}

/** Bandeja: 50 por página (07 §15, P-137). */
export const LEADS_POR_PAGINA = 50;

// ── CSV (07 §15, P-137 #258; protegido contra fórmulas como T-30 #245) ─────────

export const COLUMNAS_CSV_LEADS = [
  'Fecha de recepción',
  'Empresa',
  'RUC',
  'Contacto',
  'Cargo',
  'Correo',
  'Celular',
  'Rango de trabajadores',
  'Estado',
  'Asesor',
  'Ya es cliente',
  'Motivo de descarte',
  'Fecha de conversión',
] as const;

export interface FilaCsvLead {
  recibido_en: Date;
  empresa_nombre: string;
  ruc: string | null;
  contacto_nombre: string;
  cargo: string | null;
  email: string;
  celular: string;
  rango_trabajadores: RangoTrabajadores;
  estado: EstadoLead;
  asesor: string | null;
  ya_es_cliente: boolean;
  motivo_descarte: string | null;
  convertido_en: Date | null;
}

/** «2026-12-16 10:05» en la hora de Lima (UTC−5). */
export function fechaHoraLima(instante: Date): string {
  return new Date(instante.getTime() - 5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
}

const celdaCsv = (v: string): string => `"${neutralizarFormula(v).replace(/"/g, '""')}"`;

/**
 * CSV de la bandeja (CP-LEA-10): las columnas acordadas, separador «;», UTF-8 con BOM y saltos
 * CRLF, como el CSV de calificaciones. Cada celda se neutraliza si empieza con =, +, -, @, tabulación
 * o retorno de carro.
 */
export function generarCsvLeads(filas: readonly FilaCsvLead[]): string {
  const lineas = [COLUMNAS_CSV_LEADS.map(celdaCsv).join(';')];
  for (const f of filas) {
    lineas.push(
      [
        fechaHoraLima(f.recibido_en),
        f.empresa_nombre,
        f.ruc ?? '',
        f.contacto_nombre,
        f.cargo ?? '',
        f.email,
        f.celular,
        ETIQUETAS_RANGO_TRABAJADORES[f.rango_trabajadores],
        ETIQUETAS_ESTADO_LEAD[f.estado],
        f.asesor ?? '',
        f.ya_es_cliente ? 'Sí' : 'No',
        f.motivo_descarte ?? '',
        f.convertido_en === null ? '' : fechaHoraLima(f.convertido_en),
      ]
        .map(celdaCsv)
        .join(';'),
    );
  }
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}
