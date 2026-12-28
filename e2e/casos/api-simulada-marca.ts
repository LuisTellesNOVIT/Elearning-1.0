/**
 * API simulada para mirar la web con cada aseguradora (T-173 #626): personas, planes y avances
 * ficticios. No toca la base: responde lo que pide el navegador con `route`.
 */
import type { BrowserContext, Page } from '@playwright/test';

export type ClaveMarca = 'feseguros' | 'sanna';
export type RolSimulado =
  'trabajador' | 'supervisor' | 'admin_empresa' | 'admin_aseguradora' | 'superadmin';

export interface Sesion {
  marca: ClaveMarca;
  /** null: todavía no ingresa. */
  rol: RolSimulado | null;
}

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Código, título, categoría, portada y minutos. */
type CursoSimulado = readonly [string, string, string, string, number];

interface Textos {
  aseguradora: { clave: string; tipo: string; razon_social: string; nombre_portal: string };
  nombres: string;
  puesto: string;
  sedes: readonly string[];
  empresas: readonly string[];
  ruc: string | null;
  rubro: string | null;
  ruta: string;
  leccion: string;
  cursos: readonly CursoSimulado[];
}

const TEXTOS: Record<ClaveMarca, Textos> = {
  sanna: {
    aseguradora: {
      clave: 'sanna',
      tipo: 'iafas',
      razon_social: 'SANNA',
      nombre_portal: 'Escuela de Salud',
    },
    nombres: 'Rosa',
    puesto: 'Titular',
    sedes: ['Titulares', 'Familiares'],
    empresas: ['SANNA Total', 'SANNA Base', 'SANNA 65+'],
    ruc: null,
    rubro: null,
    ruta: 'Corazón sano',
    leccion: 'Cómo medirte la presión en casa',
    cursos: [
      ['PRESIO', 'Presión alta: mídela y contrólala', 'Corazón sano', 'sanna/corazon.svg', 40],
      ['DIABET', 'Diabetes: prevenir y vivir bien', 'Corazón sano', 'sanna/diabetes.svg', 45],
      ['INFART', 'Infarto y derrame: actúa a tiempo', 'Corazón sano', 'sanna/infarto.svg', 35],
      ['CHEQ', 'Tu chequeo según tu edad', 'Detección temprana', 'sanna/deteccion.svg', 30],
      ['ANEMIA', 'Niños sin anemia', 'Mamá y bebé', 'sanna/hijos.svg', 40],
      ['ANIMO', 'Ansiedad y estrés: pedir ayuda', 'Mente y descanso', 'sanna/mente.svg', 40],
      ['MAYOR', 'Adulto mayor activo y sin caídas', 'Adulto mayor', 'sanna/mayor.svg', 30],
      ['VACUNA', 'Vacunas al día en la familia', 'Mamá y bebé', 'sanna/familia.svg', 25],
    ],
  },
  feseguros: {
    aseguradora: {
      clave: 'feseguros',
      tipo: 'seguros',
      razon_social: 'FeSeguros',
      nombre_portal: 'Escuela de Prevención',
    },
    nombres: 'Juan',
    puesto: 'Operario de almacén',
    sedes: ['Planta Lurín', 'Sede Callao'],
    empresas: ['Empresa Andina S.A.C.', 'Constructora Pacífico S.A.', 'Minera Los Andes S.A.'],
    ruc: '20512345671',
    rubro: 'construccion',
    ruta: 'Seguridad en construcción',
    leccion: 'Cómo revisar tu arnés',
    cursos: [
      ['ALT', 'Trabajos en altura', 'Alto riesgo', 'obra.jpg', 45],
      ['EPP', 'Uso correcto de EPP', 'Seguridad', 'perfil.jpg', 30],
      ['SST', 'Seguridad y Salud en el Trabajo', 'Seguridad', 'ingresar.jpg', 60],
      ['RCP', 'Primeros auxilios y RCP', 'Emergencias', 'escuela-curso.jpg', 40],
    ],
  },
};

const SIN_BLOQUEO = { bloqueado: false, mensaje: null };
const ETIQUETA = { en_curso: 'En curso', aprobado: 'Aprobado', no_iniciado: 'No iniciado' };

function matricula(i: number, codigo: keyof typeof ETIQUETA, avance: number) {
  return {
    id: `m${String(i)}`,
    origen: 'asignacion',
    estado: codigo,
    estado_visible: { codigo, etiqueta: ETIQUETA[codigo] },
    avance_pct: avance,
    nota_final: codigo === 'aprobado' ? 18 : null,
    nota_minima: 14,
    obligatorio: true,
    fecha_limite: '2027-01-20',
    puede_rendir_desde: null,
    certificado:
      codigo === 'aprobado' ? { id: 'c1', estado: 'vigente', vence_en: '2027-12-10' } : null,
  };
}

const MATRICULAS: Record<number, ReturnType<typeof matricula> | undefined> = {
  0: matricula(0, 'en_curso', 60),
  1: matricula(1, 'no_iniciado', 0),
  3: matricula(3, 'aprobado', 100),
};

const cursosDe = (marca: ClaveMarca) =>
  TEXTOS[marca].cursos.map(([codigo, titulo, categoria, portada, duracion_min], i) => {
    const anunciado = marca === 'sanna' && i >= 6;
    const mi_matricula = MATRICULAS[i] ?? null;
    return {
      id: uuid(100 + i),
      codigo,
      titulo,
      descripcion: `Curso de demostración: ${titulo}.`,
      portada_url: `/marca/${portada}`,
      duracion_min,
      nivel: 'basico',
      obligatorio: i < 2,
      alto_riesgo: false,
      estado: anunciado ? 'anunciado' : 'publicado',
      propio: false,
      categoria: { id: `cat-${categoria}`, nombre: categoria },
      mi_matricula,
      puede_inscribirse: !anunciado && mi_matricula === null,
      bloqueo: SIN_BLOQUEO,
      lecciones_total: 5,
      lecciones_descargables: 0,
    };
  });

const insignia = (clave: string, nombre: string, obtenida: boolean) => ({
  clave,
  nombre,
  descripcion: nombre,
  obtenida,
  obtenida_en: obtenida ? '2026-12-10T15:00:00Z' : null,
});

const LOGROS = {
  puntos: 420,
  nivel: { numero: 2, nombre: 'En marcha', desde: 300 },
  siguiente_nivel: { numero: 3, nombre: 'Constante', desde: 700 },
  faltan: 280,
  racha_semanas: 3,
  semana_activa: true,
  insignias: [
    insignia('primer_certificado', 'Primer certificado', true),
    insignia('a_la_primera', 'A la primera', true),
    insignia('racha_6_semanas', 'Racha de 6 semanas', false),
  ],
  insignias_obtenidas: 2,
  insignias_total: 9,
  movimientos: [],
};

const USUARIOS = {
  activos: 124,
  con_cuenta: 96,
  por_activar: 28,
  bloqueados: 0,
  ingreso_7d: 51,
  ingreso_30d: 88,
};

const avance = (asignados: number, cumplen: number, trabajadores: number, al_dia: number) => ({
  asignados,
  cumplen,
  porcentaje: Math.round((cumplen / asignados) * 100),
  trabajadores: { trabajadores, al_dia },
  vencimientos: { vencidos: 3, por_vencer: 5 },
});

function tablero(marca: ClaveMarca, consolidado: boolean) {
  const t = TEXTOS[marca];
  return {
    fecha_corte: '2026-12-27',
    alcance: consolidado ? 'todo' : 'empresa',
    empresa: consolidado ? null : { id: 'e0', razon_social: t.empresas[0] },
    usuarios: USUARIOS,
    aprobaciones: { mes: 34, mes_anterior: 27, horas_mes: 58 },
    ...avance(210, 151, 96, 68),
    cumplimiento: { asignados: 210, cumplen: 151, porcentaje: 72 },
    por_sede: t.sedes.map((nombre, i) => ({
      sede_id: `s${String(i)}`,
      nombre,
      empresa_id: 'e0',
      empresa: t.empresas[0],
      ...avance(110 - i * 10, 84 - i * 17, 50 - i * 4, 38 - i * 8),
    })),
    cursos_criticos: cursosDe(marca)
      .slice(0, 4)
      .map((c, i) => ({
        curso_id: c.id,
        titulo: c.titulo,
        alto_riesgo: false,
        asignados: 60,
        cumplen: 30 + i * 7,
        porcentaje: 50 + i * 11,
      })),
    por_empresa: consolidado
      ? t.empresas.map((razon_social, i) => ({
          empresa_id: `e${String(i)}`,
          razon_social,
          usuarios: USUARIOS,
          ...avance(210, 151 - i * 20, 96, 68 - i * 9),
        }))
      : [],
  };
}

function reporte(marca: ClaveMarca) {
  const t = TEXTOS[marca];
  const tb = tablero(marca, false);
  const grupo = (nombre: string) => ({
    id: nombre,
    nombre,
    trabajadores: 48,
    asignados: 100,
    cumplen: 72,
    porcentaje: 72,
    vencidos: 2,
    nota_promedio: 16.4,
  });
  return {
    empresa: { id: 'e0', razon_social: t.empresas[0], ruc: t.ruc },
    periodo: { desde: '2026-10-01', hasta: '2026-12-27' },
    fecha_corte: '2026-12-27',
    indicadores: {
      cumplimiento: tb.cumplimiento,
      trabajadores: tb.trabajadores,
      con_cursos_vencidos: 3,
      vencimientos: tb.vencimientos,
      horas: { total: 58, por_trabajador: 0.6 },
      nota_promedio: 16.4,
      cursos_activos: { total: 6, obligatorios: 2 },
      certificados_vigentes: 40,
    },
    por_area: [grupo('General')],
    por_sede: t.sedes.map(grupo),
    cursos_criticos: tb.cursos_criticos.map((c) => ({ ...c, inscritos: 60, nota_promedio: 16 })),
    trabajadores: [
      {
        usuario_id: 'u1',
        nombre: 'María Salas Díaz',
        cargo: t.puesto,
        sede: t.sedes[0],
        avance: { cumplen: 1, asignados: 2, porcentaje: 50 },
        por_vencer: 0,
        nota_promedio: 16,
        estado: { codigo: 'atrasado', etiqueta: 'Atrasado' },
      },
    ],
  };
}

/** Calificaciones y certificados del panel: una persona aprobada y otra que debe rendir de nuevo. */
function calificaciones(marca: ClaveMarca) {
  const t = TEXTOS[marca];
  const empresa = { id: 'e0', razon_social: t.empresas[0] };
  const fila = (i: number, nombre: string, aprobado: boolean) => ({
    matricula_id: `m${String(i)}`,
    usuario: {
      id: `u${String(i)}`,
      nombre,
      nro_documento: `4000010${String(i)}`,
      cargo: t.puesto,
      sede: { id: 's0', nombre: t.sedes[0] },
    },
    empresa,
    curso: { id: 'c0', titulo: t.cursos[0]?.[1] },
    obligatorio: true,
    avance_pct: 100,
    nota_final: aprobado ? 18 : 12,
    nota_minima: 14,
    intentos: 1,
    estado: aprobado
      ? { codigo: 'aprobado', etiqueta: 'Aprobado' }
      : { codigo: 'desaprobado', etiqueta: 'Desaprobado' },
    requiere_accion: !aprobado,
    texto_puede_rendir: null,
    fecha_evaluacion: '2026-12-10',
    vence_en: aprobado ? '2027-12-10' : null,
    dias_para_vencer: null,
    certificado: aprobado ? { id: 'c1', codigo: 'X-2026-ABCDEFGH', revocado: false } : null,
    recertificacion: null,
  });
  const filas = [fila(1, 'María Salas Díaz', true), fila(2, 'Carlos Vega Ruiz', false)];
  const grupo = (nombre: string | undefined) => ({
    id: nombre,
    nombre,
    evaluaciones: 2,
    aprobacion_pct: 50,
    promedio: 15,
  });
  return {
    resumen: {
      indicadores: {
        promedio: 15,
        evaluaciones: 2,
        aprobados: 1,
        aprobacion_pct: 50,
        desaprobados: 1,
        recertificacion: { total: 0, vencidos: 0, por_vencer: 0 },
        pendientes: { total: 0, en_curso: 0, no_iniciado: 0 },
      },
      distribucion: [],
      por_curso: [grupo(t.cursos[0]?.[1])],
      por_sede: [grupo(t.sedes[0])],
      estados: [{ estado: 'todos', etiqueta: 'Todos', cantidad: 2 }],
      filas_filtradas: 2,
      filas_total: 2,
      hay_filtros: false,
    },
    lista: {
      datos: filas.map((f) => ({
        usuario: { ...f.usuario, sede: t.sedes[0] },
        empresa,
        estado: f.estado,
        requiere_accion: f.requiere_accion,
        promedio: f.nota_final,
        cursos_al_dia: f.requiere_accion ? 0 : 1,
        cursos_total: 1,
        cursos: [f],
      })),
      total: 2,
      page: 1,
      por_pagina: 50,
    },
  };
}

function certificados(marca: ClaveMarca) {
  const t = TEXTOS[marca];
  const curso = t.cursos[0];
  return {
    datos: [
      {
        id: 'c1',
        codigo: 'X-2026-ABCDEFGH',
        estado: { codigo: 'vigente', etiqueta: 'Vigente' },
        trabajador: {
          id: 'u1',
          nombre: 'María Salas Díaz',
          tipo_documento: 'dni',
          nro_documento: '40000101',
        },
        sede: { id: 's0', nombre: t.sedes[0] },
        empresa: { id: 'e0', nombre: t.empresas[0] },
        curso: { id: 'c0', codigo: curso?.[0], titulo: curso?.[1] },
        nota: 18,
        emitido_en: '2026-12-10',
        vence_en: '2027-12-10',
        descargable: true,
        enlace_verificacion: '/verificar/X-2026-ABCDEFGH',
      },
    ],
    total: 1,
    page: 1,
    por_pagina: 20,
    estados: [{ estado: 'todos', etiqueta: 'Todos', cantidad: 1 }],
    cursos: [],
    sedes: [],
  };
}

const portalDe = (rol: RolSimulado) =>
  rol === 'trabajador'
    ? 'trabajador'
    : rol === 'superadmin' || rol === 'admin_aseguradora'
      ? 'consola'
      : 'admin';

const PERMISOS =
  'empresa.listar empresa.crear empresa.configurar reporte.ver tablero.ver usuario.ver usuario.crear usuario.listar curso.gestionar calificacion.ver ruta.gestionar certificado.ver comunidad.moderar activacion.ver activacion.aseguradora lead.gestionar integracion.gestionar'.split(
    ' ',
  );

const idUsuario = (marca: ClaveMarca) => uuid(marca === 'sanna' ? 2 : 1);

function perfil(rol: RolSimulado, marca: ClaveMarca) {
  const t = TEXTOS[marca];
  const familiar = (id: string, nombre: string, parentesco: string, aprobados: number) => ({
    id,
    nombre,
    parentesco,
    cursos_aprobados: aprobados,
    cursos_en_curso: 1,
  });
  return {
    id: idUsuario(marca),
    nombres: t.nombres,
    apellido_paterno: 'Quispe',
    apellido_materno: 'Rojas',
    tipo_documento: 'dni',
    nro_documento: '40000001',
    email: 'persona@ejemplo.pe',
    correo_pendiente: null,
    celular: null,
    foto_url: null,
    puesto: t.puesto,
    sede: t.sedes[0],
    area: null,
    ingreso: 'password',
    debe_cambiar_password: false,
    roles: [rol],
    portal: portalDe(rol),
    permisos: PERMISOS,
    empresa: {
      id: 'e0',
      razon_social: t.empresas[0],
      nombre_portal: null,
      mensaje_bienvenida: null,
      logo_url: null,
    },
    aseguradora: rol === 'superadmin' ? null : t.aseguradora,
    familia:
      marca === 'sanna' && rol === 'trabajador'
        ? {
            titular: true,
            integrantes: [
              familiar('f1', 'Luis Huamán Soto', 'conyuge', 2),
              familiar('f2', 'Elena Rojas Díaz', 'padre_madre', 0),
            ],
          }
        : null,
  };
}

function usuarios(marca: ClaveMarca) {
  const t = TEXTOS[marca];
  const persona = (i: number, nombres: string, rol: RolSimulado, avance_pct: number | null) => ({
    id: `u${String(i)}`,
    nombres,
    apellido_paterno: 'Salas',
    apellido_materno: 'Díaz',
    tipo_documento: 'dni',
    nro_documento: `4000010${String(i)}`,
    email: `persona${String(i)}@ejemplo.pe`,
    celular: null,
    estado: 'activo',
    origen: 'manual',
    sede: { id: 's0', nombre: t.sedes[0] },
    area: null,
    puesto: { id: 'p0', nombre: t.puesto },
    roles: [{ clave: rol }],
    ultimo_acceso: null,
    avance_pct,
  });
  const datos = [
    persona(1, 'María', 'trabajador', 80),
    persona(2, 'Carlos', 'supervisor', null),
    persona(3, 'Ana', 'admin_empresa', 100),
  ];
  return { datos, total: 3, page: 1, pagina: 1, por_pagina: 20 };
}

function clientes(marca: ClaveMarca) {
  const t = TEXTOS[marca];
  return {
    aseguradoras: [],
    datos: t.empresas.map((razon_social, i) => ({
      id: `e${String(i)}`,
      razon_social,
      ruc: t.ruc,
      rubro: t.rubro,
      origen: 'manual',
      estado: 'activa',
      usuarios_activos: 124 - i * 30,
      porcentaje_ingreso_30d: 70,
      porcentaje_cumplimiento: 72 - i * 8,
      creado_en: '2026-12-01T12:00:00Z',
    })),
    total: 3,
    pagina: 1,
    por_pagina: 20,
    indicadores: {
      clientes_activos: 3,
      usuarios_activos: 280,
      usuarios_ingreso_30d: 201,
      porcentaje_ingreso_30d: 72,
      cumplimiento: { asignados: 210, cumplen: 151, porcentaje: 72 },
    },
  };
}

const tokens = (marca: ClaveMarca, rol: RolSimulado) => ({
  access_token: `${b64({ alg: 'none' })}.${b64({ sub: idUsuario(marca) })}.x`,
  token_type: 'Bearer',
  expira_en: 900,
  debe_cambiar_password: false,
  portal: portalDe(rol),
});

/** Respuesta de la API, o null si pide sesión y no la hay. */
export function respuesta(p: string, { marca, rol }: Sesion): unknown {
  const t = TEXTOS[marca];
  if (p === '/marcas') return [TEXTOS.feseguros.aseguradora, TEXTOS.sanna.aseguradora];
  if (p.startsWith('/marcas/')) {
    const m = p.endsWith('sanna') ? TEXTOS.sanna : TEXTOS.feseguros;
    return { ...m.aseguradora, whatsapp_soporte: null };
  }
  if (p.includes('verifica')) {
    return {
      codigo: 'X-2026-ABCDEFGH',
      estado: { codigo: 'vigente', etiqueta: 'Vigente' },
      trabajador: 'María Salas',
      curso: t.cursos[0]?.[1],
      emitido_en: '2026-12-10',
      vence_en: '2027-12-10',
      marca,
    };
  }
  if (rol === null) return null;
  if (p === '/auth/refresh') return tokens(marca, rol);
  if (p === '/me') return perfil(rol, marca);
  const cursos = cursosDe(marca);
  const mias = Object.entries(MATRICULAS).map(([i, m]) => ({
    ...m,
    bloqueo: SIN_BLOQUEO,
    curso: cursos[Number(i)],
  }));
  if (p === '/me/inicio') {
    return {
      pendientes: mias.slice(0, 2),
      continuar: {
        matricula: mias[0],
        leccion: {
          id: 'l1',
          titulo: t.leccion,
          tipo: 'video',
          duracion_min: 6,
          modulo: { titulo: 'Módulo 1', orden: 1 },
        },
        resumen: { lecciones: 5, completadas: 3, minutos_faltan: 14 },
        actividad_en: '2026-12-26T15:00:00Z',
      },
      certificados_por_vencer: [],
      situacion: {
        por_terminar: [
          {
            curso_id: cursos[0]?.id,
            titulo: cursos[0]?.titulo,
            avance_pct: 60,
            fecha_limite: '2027-01-20',
          },
        ],
        certificados_vigentes: 1,
        proximo_vencimiento: '2027-12-10',
      },
      repasos: [],
      practicas: [],
    };
  }
  if (p === '/me/logros') return LOGROS;
  if (p === '/me/matriculas') return { datos: mias, total: mias.length };
  if (p === '/me/certificados') {
    return {
      datos: [
        {
          id: 'c1',
          codigo: 'X-2026-ABCDEFGH',
          curso: { id: cursos[3]?.id, titulo: cursos[3]?.titulo },
          estado: { codigo: 'vigente', etiqueta: 'Vigente' },
          emitido_en: '2026-12-10',
          vence_en: '2027-12-10',
          url_verificacion: 'http://localhost/verificar/X-2026-ABCDEFGH',
          recertificacion_matricula_id: null,
        },
      ],
      total: 1,
    };
  }
  if (p === '/me/preferencias') {
    return { acepta_whatsapp: false, fecha_aceptacion_whatsapp: null, celular: null };
  }
  if (p === '/me/rutas') {
    const pasos = cursos.slice(0, 3).map((c, i) => ({
      id: c.id,
      codigo: c.codigo,
      titulo: c.titulo,
      duracion_min: c.duracion_min,
      orden: i + 1,
      prerrequisito_curso_id: null,
      matricula_id: null,
      estado_visible:
        i === 0
          ? { codigo: 'en_curso', etiqueta: 'En curso' }
          : { codigo: 'no_iniciado', etiqueta: 'No iniciado' },
      avance_pct: i === 0 ? 60 : 0,
      fecha_limite: null,
      certificado: null,
      bloqueo: SIN_BLOQUEO,
    }));
    const ruta = { id: 'r1', nombre: t.ruta, descripcion: null, duracion_min: 150 };
    return {
      total: 1,
      datos: [{ ...ruta, cursos_aprobados: 0, cursos_total: 3, avance_pct: 20, cursos: pasos }],
    };
  }
  if (p === '/cursos') {
    const nombres = [...new Set(cursos.map((c) => c.categoria.nombre))];
    return {
      datos: cursos,
      categorias: nombres.map((nombre) => ({ id: `cat-${nombre}`, nombre })),
      recomendados: [],
    };
  }
  if (/^\/cursos\/[^/]+$/.test(p)) {
    const propios = { modulos: [], continuar_leccion_id: null, puede_resenar: false };
    return { ...cursos.find((c) => p.endsWith(c.id)), ...propios, mi_resena: null };
  }
  if (p.endsWith('/resenas')) {
    return { datos: [], total: 0, page: 1, por_pagina: 10, promedio: null, distribucion: [] };
  }
  if (p === '/tablero') return tablero(marca, portalDe(rol) === 'consola');
  if (p === '/reportes/avance') return reporte(marca);
  // RN-SEG-15 (#625): solo la pide una marca de salud.
  if (p === '/reportes/cursos-privados') {
    return {
      nivel: 'sensibles',
      mensaje: 'De estos cursos solo se ven cantidades.',
      cursos: [
        {
          curso_id: uuid(100),
          titulo: 'Ansiedad, estrés y depresión',
          personas: { valor: 12, texto: '12' },
          terminaron: { valor: null, texto: 'Menos de 5' },
        },
      ],
      familiares: null,
    };
  }
  if (p === '/calificaciones/resumen') return calificaciones(marca).resumen;
  if (p === '/calificaciones') return calificaciones(marca).lista;
  if (p === '/certificados') return certificados(marca);
  if (p === '/usuarios') return usuarios(marca);
  if (p === '/empresas' || p === '/clientes') return clientes(marca);
  if (/^\/(sedes|areas|puestos|roles|permisos)$/.test(p)) return [];
  return { datos: [], data: [], total: 0, no_leidas: 0 };
}

/** Pone la API simulada. La sesión se puede cambiar durante la prueba (ingresar y cerrar sesión). */
export async function simularApi(donde: Page | BrowserContext, sesion: Sesion): Promise<void> {
  await donde.route('**/v1/**', async (ruta) => {
    const p = new URL(ruta.request().url()).pathname.replace(/^\/v1/, '');
    if (p === '/auth/login') {
      sesion.rol = 'trabajador';
      await ruta.fulfill({ json: tokens(sesion.marca, sesion.rol) });
      return;
    }
    if (p === '/auth/logout') {
      sesion.rol = null;
      await ruta.fulfill({ json: { ok: true } });
      return;
    }
    const json = respuesta(p, sesion);
    await (json === null
      ? ruta.fulfill({ status: 401, json: { error: { codigo: 'NO_AUTENTICADO', mensaje: '' } } })
      : ruta.fulfill({ json }));
  });
}
