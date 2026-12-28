/**
 * T-172 (#625): palabras con las que cada tipo de aseguradora nombra lo mismo. Las claves de rol, las
 * tablas y las rutas no cambian: solo cambia lo que se lee.
 */

/** `aseguradora.tipo` (05-enums-y-catalogos.md). */
export const TIPOS_ASEGURADORA = ['seguros', 'iafas'] as const;
export type TipoAseguradora = (typeof TIPOS_ASEGURADORA)[number];

/** Un sustantivo con su género, para armar «el trabajador», «la empresa», «los afiliados». */
export interface Termino {
  singular: string;
  plural: string;
  genero: 'm' | 'f';
}

export interface Vocabulario {
  /** Quien lleva los cursos. */
  trabajador: Termino;
  /** Fila de la tabla `empresa`. */
  empresa: Termino;
  supervisor: Termino;
  adminEmpresa: Termino;
  adminAseguradora: Termino;
  aseguradora: Termino;
  sede: Termino;
  puesto: Termino;
  equipo: Termino;
  /** Nombre del rol tal como se muestra; las claves son las de la tabla `rol`. */
  roles: Readonly<
    Record<
      'trabajador' | 'supervisor' | 'admin_empresa' | 'admin_aseguradora' | 'superadmin',
      string
    >
  >;
}

const t = (singular: string, plural: string, genero: 'm' | 'f'): Termino => ({
  singular,
  plural,
  genero,
});

export const VOCABULARIOS: Readonly<Record<TipoAseguradora, Vocabulario>> = {
  seguros: {
    trabajador: t('trabajador', 'trabajadores', 'm'),
    empresa: t('empresa', 'empresas', 'f'),
    supervisor: t('supervisor', 'supervisores', 'm'),
    adminEmpresa: t('admin de empresa', 'admins de empresa', 'm'),
    adminAseguradora: t('admin de aseguradora', 'admins de aseguradora', 'm'),
    aseguradora: t('aseguradora', 'aseguradoras', 'f'),
    sede: t('sede', 'sedes', 'f'),
    puesto: t('puesto', 'puestos', 'm'),
    equipo: t('equipo', 'equipos', 'm'),
    roles: {
      trabajador: 'Trabajador',
      supervisor: 'Supervisor',
      admin_empresa: 'Admin de empresa',
      admin_aseguradora: 'Admin de aseguradora',
      superadmin: 'Superadmin NOVIT',
    },
  },
  iafas: {
    trabajador: t('afiliado', 'afiliados', 'm'),
    empresa: t('plan', 'planes', 'm'),
    supervisor: t('asesor de salud', 'asesores de salud', 'm'),
    adminEmpresa: t('gestor del plan', 'gestores del plan', 'm'),
    adminAseguradora: t('administrador', 'administradores', 'm'),
    aseguradora: t('IAFAS', 'IAFAS', 'f'),
    sede: t('grupo', 'grupos', 'm'),
    puesto: t('perfil', 'perfiles', 'm'),
    equipo: t('grupo de afiliados', 'grupos de afiliados', 'm'),
    roles: {
      trabajador: 'Afiliado',
      supervisor: 'Asesor de salud',
      admin_empresa: 'Gestor del plan',
      admin_aseguradora: 'Administrador',
      superadmin: 'Superadmin NOVIT',
    },
  },
};

/**
 * RN-ORG-10: en una empresa cliente de una IAFAS las personas son afiliados, pero la empresa, sus
 * sedes, sus puestos y sus supervisores se llaman como en cualquier empresa.
 */
const EMPRESA_CLIENTE: Vocabulario = {
  ...VOCABULARIOS.seguros,
  trabajador: VOCABULARIOS.iafas.trabajador,
  aseguradora: VOCABULARIOS.iafas.aseguradora,
  adminAseguradora: VOCABULARIOS.iafas.adminAseguradora,
  adminEmpresa: t(
    'administrador de la empresa cliente',
    'administradores de la empresa cliente',
    'm',
  ),
  roles: {
    ...VOCABULARIOS.seguros.roles,
    trabajador: 'Afiliado',
    admin_empresa: 'Administrador de la empresa cliente',
    admin_aseguradora: 'Administrador',
  },
};

export function vocabularioDe(
  tipo: TipoAseguradora | null | undefined,
  empresaCliente = false,
): Vocabulario {
  if (tipo === 'iafas' && empresaCliente) return EMPRESA_CLIENTE;
  return VOCABULARIOS[tipo ?? 'seguros'];
}

/** «el trabajador», «la empresa», «los planes». */
export function conArticulo(termino: Termino, plural = false): string {
  const articulo = termino.genero === 'f' ? (plural ? 'las' : 'la') : plural ? 'los' : 'el';
  return `${articulo} ${plural ? termino.plural : termino.singular}`;
}

/** «1 afiliado», «3 afiliados». */
export function contar(cantidad: number, termino: Termino): string {
  return `${String(cantidad)} ${cantidad === 1 ? termino.singular : termino.plural}`;
}

type Par = readonly [RegExp, string];

/**
 * Textos ya escritos para FeSeguros, dichos con las palabras de una IAFAS. Primero las frases en las
 * que cambia el género («tu empresa te inscribió» → «tu plan te inscribió»); después las palabras.
 */
const A_IAFAS: readonly Par[] = [
  [/\bempresas activas\b/g, 'planes activos'],
  [/\bempresa activa\b/g, 'plan activo'],
  [/\bNinguna empresa\b/g, 'Ningún plan'],
  [/\bla misma empresa\b/g, 'el mismo plan'],
  [/\bla empresa suspendida\b/g, 'el plan suspendido'],
  [/\bempresa suspendida\b/g, 'plan suspendido'],
  [/\buna empresa\b/g, 'un plan'],
  [/\bUna empresa\b/g, 'Un plan'],
  [/\besta empresa\b/g, 'este plan'],
  [/\bEsta empresa\b/g, 'Este plan'],
  [/\botra empresa\b/g, 'otro plan'],
  [/\bde la empresa\b/g, 'del plan'],
  [/\ba la empresa\b/g, 'al plan'],
  [/\bla empresa\b/g, 'el plan'],
  [/\bLa empresa\b/g, 'El plan'],
  [/\blas empresas\b/g, 'los planes'],
  [/\bLas empresas\b/g, 'Los planes'],
  [/\bempresas\b/g, 'planes'],
  [/\bEmpresas\b/g, 'Planes'],
  [/\bempresa\b/g, 'plan'],
  [/\bEmpresa\b/g, 'Plan'],
  [/\btrabajadores\b/g, 'afiliados'],
  [/\bTrabajadores\b/g, 'Afiliados'],
  [/\btrabajadora\b/g, 'afiliada'],
  [/\btrabajador\b/g, 'afiliado'],
  [/\bTrabajador\b/g, 'Afiliado'],
  [/\bsupervisores\b/g, 'asesores de salud'],
  [/\bSupervisores\b/g, 'Asesores de salud'],
  [/\bsupervisor\b/g, 'asesor de salud'],
  [/\bSupervisor\b/g, 'Asesor de salud'],
  [/\btodas las sedes\b/g, 'todos los grupos'],
  [/\bTodas las sedes\b/g, 'Todos los grupos'],
  [/\buna sede\b/g, 'un grupo'],
  [/\bde la sede\b/g, 'del grupo'],
  [/\bla sede\b/g, 'el grupo'],
  [/\blas sedes\b/g, 'los grupos'],
  [/\bsede\b/g, 'grupo'],
  [/\bsedes\b/g, 'grupos'],
  // Solo como encabezado o etiqueta: dentro de un texto pueden ser un nombre propio («Sede Norte»).
  [/^Sede$/, 'Grupo'],
  [/^Sedes$/, 'Grupos'],
  [/^Cargo$/, 'Perfil'],
  [/\bcuidar a tu equipo\b/g, 'cuidar a los tuyos'],
  // Niveles (RN-LOG-05) e insignias (RN-LOG-06) de los logros.
  [/\bObservador\b/g, 'Explorador'],
  [/\bPracticante\b/g, 'Constante'],
  [/\bPrevencionista\b/g, 'Promotor de bienestar'],
  [/\bLíder en prevención\b/g, 'Líder en bienestar'],
  [/\bColaborador destacado\b/g, 'Participante destacado'],
  [/\bcolaboradores\b/g, 'participantes'],
  [/\bReferente SST\b/g, 'Referente de salud'],
];

/** Los de una empresa cliente: sigue siendo «empresa», con sedes, puestos y supervisores. */
const A_EMPRESA_CLIENTE = A_IAFAS.filter(
  ([de]) => !/empresa|supervisor|sede|cargo/i.test(de.source),
);

/** Texto de la plataforma con el vocabulario del tipo. En `seguros` devuelve el mismo texto. */
export function conVocabulario(
  texto: string,
  tipo: TipoAseguradora | null | undefined,
  empresaCliente = false,
): string {
  if ((tipo ?? 'seguros') === 'seguros') return texto;
  const pares = empresaCliente ? A_EMPRESA_CLIENTE : A_IAFAS;
  // Las variables {{empresa}}, {{trabajador}}… no se tocan.
  return texto
    .split(/(\{\{\w+\}\})/)
    .map((parte, i) =>
      i % 2 === 1 ? parte : pares.reduce((x, [de, a]) => x.replace(de, a), parte),
    )
    .join('');
}
