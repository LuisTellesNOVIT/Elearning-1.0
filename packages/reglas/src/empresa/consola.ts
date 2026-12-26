/**
 * Consola de clientes (HU-S01 #90; DF §6.1, P-136 #257, P-156 #320): alta manual, suspensión y
 * reactivación, «Nombrar admin» e indicadores de uso. Funciones puras; la API las aplica.
 */
import { MENSAJE_RUC_INVALIDO, rucValido } from '../integraciones/emifast.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/** 05, enum `empresa_estado`. */
export const ESTADOS_EMPRESA = ['activa', 'suspendida', 'baja'] as const;
export type EstadoEmpresa = (typeof ESTADOS_EMPRESA)[number];

/** 05, enum `empresa_rubro`. */
export const RUBROS_EMPRESA = [
  'mineria',
  'construccion',
  'industria',
  'servicios',
  'otro',
] as const;
export type RubroEmpresa = (typeof RUBROS_EMPRESA)[number];

/** 05, enum `empresa_origen`. */
export const ORIGENES_EMPRESA = ['manual', 'emifast', 'lead'] as const;
export type OrigenEmpresa = (typeof ORIGENES_EMPRESA)[number];

export const ETIQUETAS_RUBRO: Readonly<Record<RubroEmpresa, string>> = {
  mineria: 'Minería',
  construccion: 'Construcción',
  industria: 'Industria',
  servicios: 'Servicios',
  otro: 'Otro',
};

export const ETIQUETAS_ORIGEN: Readonly<Record<OrigenEmpresa, string>> = {
  manual: 'Manual',
  emifast: 'Emifast',
  lead: 'Lead',
};

export const ETIQUETAS_ESTADO_EMPRESA: Readonly<Record<EstadoEmpresa, string>> = {
  activa: 'Activa',
  suspendida: 'Suspendida',
  baja: 'De baja',
};

/** P-136 (#257): «uso» = usuarios activos que ingresaron en los últimos 30 días. */
export const DIAS_USO = 30;
/** 07 §2, GET /empresas: paginación de 50, hasta 100. */
export const CLIENTES_POR_PAGINA = 50;
export const CLIENTES_POR_PAGINA_MAXIMO = 100;

/** RN-ORG-03 (P-136): el motivo de la suspensión tiene de 5 a 300 caracteres. */
export const LIMITES_MOTIVO_SUSPENSION = { minimo: 5, maximo: 300 } as const;

/** RN-ORG-03 (P-136): texto de la confirmación de la pantalla. */
export const MENSAJE_CONFIRMAR_SUSPENSION =
  'Sus usuarios no podrán ingresar y no se les enviarán mensajes. Sus datos se conservan.';
/**
 * RN-ORG-03: la especificación pide 422 sin fijar el texto; se sigue la forma de los demás
 * mensajes de largo (propuesta en la pregunta funcional de HU-S01).
 */
export const MENSAJE_MOTIVO_SUSPENSION = 'Escribe un motivo de 5 a 300 caracteres.';
/** 08 · `empresa.estado`: el texto sigue el de las demás máquinas («… no puede pasar a ese estado.»). */
export const MENSAJE_TRANSICION_EMPRESA = 'La empresa no puede pasar a ese estado.';
/** RN-ORG-08 (P-156 #320): «Nombrar admin» en una empresa que ya tiene admin activo o invitado. */
export const MENSAJE_EMPRESA_CON_ADMIN = 'La empresa ya tiene un admin.';
/** RN-INT-10: el mismo texto de la razón social del PUT de Emifast. */
export const MENSAJE_RAZON_SOCIAL = 'Indica la razón social (hasta 150 caracteres).';
/** Selector del rubro: sigue la forma de «Elige una sede de la empresa.» (HU-A02). */
export const MENSAJE_ELIGE_RUBRO = 'Elige el rubro.';

export type AccionSuspension = 'suspender' | 'reactivar';

/**
 * 08 · `empresa.estado` (P-136 #257): activa → suspendida (suspender) y suspendida → activa
 * (reactivar). Cualquier otra, por ejemplo suspender una ya suspendida, es 409 TRANSICION_INVALIDA;
 * `baja` no se alcanza desde la consola.
 */
export function transicionEmpresa(
  de: EstadoEmpresa,
  accion: AccionSuspension,
): Resultado<EstadoEmpresa> {
  if (accion === 'suspender' && de === 'activa') return exito('suspendida');
  if (accion === 'reactivar' && de === 'suspendida') return exito('activa');
  return fallo({
    regla: '08-maquinas-de-estado',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJE_TRANSICION_EMPRESA,
  });
}

/** RN-ORG-03: motivo obligatorio al suspender (5 a 300 caracteres, sin contar espacios de borde). */
export function validarMotivoSuspension(motivo: unknown): Resultado<string> {
  const texto = typeof motivo === 'string' ? motivo.trim() : '';
  if (
    texto.length < LIMITES_MOTIVO_SUSPENSION.minimo ||
    texto.length > LIMITES_MOTIVO_SUSPENSION.maximo
  ) {
    return fallo({ regla: 'RN-ORG-03', codigo: 'VALIDACION', mensaje: MENSAJE_MOTIVO_SUSPENSION });
  }
  return exito(texto);
}

/** RN-ORG-01: 11 dígitos, empieza con 10 o 20 y dígito verificador módulo 11. */
export function validarRuc(ruc: unknown): Resultado<string> {
  const texto = typeof ruc === 'string' ? ruc.trim() : '';
  if (!rucValido(texto)) {
    return fallo({ regla: 'RN-ORG-01', codigo: 'VALIDACION', mensaje: MENSAJE_RUC_INVALIDO });
  }
  return exito(texto);
}

/** empresa.razon_social: VARCHAR(150); de 2 caracteres como en Emifast. Espacios internos simples. */
export function validarRazonSocial(razon: unknown): Resultado<string> {
  const texto = typeof razon === 'string' ? razon.trim().replace(/\s+/g, ' ') : '';
  if (texto.length < 2 || texto.length > 150) {
    return fallo({ regla: 'RN-ORG-08', codigo: 'VALIDACION', mensaje: MENSAJE_RAZON_SOCIAL });
  }
  return exito(texto);
}

export function validarRubro(rubro: unknown): Resultado<RubroEmpresa> {
  if (typeof rubro === 'string' && (RUBROS_EMPRESA as readonly string[]).includes(rubro)) {
    return exito(rubro as RubroEmpresa);
  }
  return fallo({ regla: 'RN-ORG-08', codigo: 'VALIDACION', mensaje: MENSAJE_ELIGE_RUBRO });
}

/** Porcentaje entero (P-136: «% que ingresó en 30 días»); null si no hay base. */
export function porcentajeEntero(parte: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((parte / total) * 100);
}

/** ¿El último acceso cae dentro de los últimos 30 días (P-136)? */
export function ingresoReciente(ultimoAcceso: Date | null, ahora: Date, dias = DIAS_USO): boolean {
  if (ultimoAcceso === null) return false;
  return ahora.getTime() - ultimoAcceso.getTime() <= dias * 24 * 60 * 60 * 1000;
}

/** Uso de la plataforma (T-169 #617). «Activo» es el de P-127: no dado de baja. */
export interface UsoUsuarios {
  activos: number;
  con_cuenta: number;
  por_activar: number;
  bloqueados: number;
  ingreso_7d: number;
  ingreso_30d: number;
}

/**
 * Cuenta los usuarios de RN-ORG-02 (P-127, P-136): los inactivos quedan fuera; pre-matriculados e
 * invitados están «por activar», y los ingresos son por su último acceso.
 */
export function usoDeUsuarios(
  usuarios: readonly { estado: string; ultimo_acceso: Date | null }[],
  ahora: Date,
): UsoUsuarios {
  const activos = usuarios.filter((u) => u.estado !== 'inactivo');
  const cuenta = (si: (u: (typeof activos)[number]) => boolean) => activos.filter(si).length;
  return {
    activos: activos.length,
    con_cuenta: cuenta((u) => u.estado === 'activo'),
    por_activar: cuenta((u) => u.estado === 'pre_matriculado' || u.estado === 'invitado'),
    bloqueados: cuenta((u) => u.estado === 'bloqueado'),
    ingreso_7d: cuenta((u) => ingresoReciente(u.ultimo_acceso, ahora, 7)),
    ingreso_30d: cuenta((u) => ingresoReciente(u.ultimo_acceso, ahora)),
  };
}
