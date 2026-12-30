import type { TransaccionPrisma } from '@novit/db';
import {
  ACLARACION_SELLO,
  marcaPorClave,
  textoDeMarca,
  enUltimos12Meses,
  diaDeLima,
  ETIQUETAS_TIPO_CHARLA,
  horasDeCharla,
  SIN_LISTA_FIRMADA,
  type TipoCharla,
  TIPOS_CHARLA,
} from '@novit/reglas';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { logoDePdf } from '../../marcas/logos-pdf.js';
import { libroDeMarca } from '../../marcas/marca-documento.js';
import { LOGO_FESEGUROS_PNG_BASE64 } from '../../reportes/marca-pdf.js';
import {
  AMBAR,
  AZUL,
  BLANCO,
  GRIS,
  Lienzo,
  MARGEN,
  UTIL,
  VERDE,
} from '../../reportes/pdf-reporte-avance.js';
import {
  type AlcancePanel,
  cargarPlanilla,
  nombreCompleto,
  polizaVigenteDe,
  porcentajeDePlanilla,
} from './panel-activacion.js';

/**
 * Reporte de cumplimiento SST para SUNAFIL (RN-ACT-14, RN-REP-03, P-119 #218; HU-A14 #78): el
 * registro de inducción, capacitación, entrenamiento y simulacros de la Ley 29783 con los datos de
 * la plataforma. Se descarga siempre; el sello solo aparece si está otorgado, con la aclaración de
 * que es un reconocimiento de la aseguradora y no una certificación de SUNAFIL. Un registro para el
 * curso base (virtual) y uno por cada charla cerrada de los últimos 12 meses; las charlas sin lista
 * firmada van marcadas «Sin lista firmada».
 */

export interface RegistroAsistente {
  nombre: string;
  documento: string;
  cargo: string | null;
  fecha: Date;
  nota: number | null;
  conformidad: string;
}

export interface RegistroCapacitacion {
  titulo: string;
  tipo: TipoCharla;
  tema: string;
  modalidad: string;
  fecha: Date | null;
  horas: string;
  capacitador: string;
  responsable: string | null;
  lista_firmada: boolean | null;
  asistentes: RegistroAsistente[];
}

export interface DatosCumplimiento {
  /** `aseguradora.clave` (T-178 #634); sin ella, FeSeguros. */
  marca?: string;
  empresa: { razon_social: string; ruc: string };
  poliza: { numero: string; vigencia_desde: Date; vigencia_hasta: Date } | null;
  emitido: Date;
  sello: { otorgado_en: Date | null } | null;
  indicadores: {
    activados: number;
    total: number;
    porcentaje: number;
    en_charla: number;
    curso_base: string | null;
    curso_base_aprobado: number;
    certificados_vigentes: number;
    horas: number;
    charlas: number;
  };
  registros: RegistroCapacitacion[];
  pendientes: { sin_activar: number; inclusion_sctr: number; sin_curso_base: number };
  responsable: string;
}

const fechaCorta = (f: Date): string =>
  f.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
const fechaDia = (f: Date): string =>
  f.toLocaleDateString('es-PE', {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
const hora = (f: Date): string =>
  f.toLocaleTimeString('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const doc = (tipo: string, nro: string) => (tipo === 'dni' ? nro : `${tipo.toUpperCase()} ${nro}`);

/** Lee lo necesario con la transacción de quien pide (ya autorizado y en su alcance). */
export async function datosCumplimiento(
  tx: TransaccionPrisma,
  panel: AlcancePanel,
  usuarioId: string,
  ahora: Date,
): Promise<DatosCumplimiento> {
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { id: panel.empresaId },
    select: {
      razon_social: true,
      ruc: true,
      aseguradora: {
        select: {
          clave: true,
          curso_base: { select: { id: true, titulo: true, duracion_min: true } },
        },
      },
    },
  });
  const cursoBase = empresa.aseguradora.curso_base;
  const poliza = await polizaVigenteDe(tx, panel.empresaId, ahora);
  const planilla =
    poliza === null
      ? []
      : await cargarPlanilla(tx, {
          empresaId: panel.empresaId,
          polizaId: poliza.id,
          sedes: null,
          cursoBaseId: cursoBase?.id ?? null,
          ahora,
        });
  const pct = porcentajeDePlanilla(planilla, ahora);
  const ids = planilla.map((t) => t.usuario_id);
  const hoy = diaDeLima(ahora);
  const [sello, aprobadas, certificados, charlas, inclusion, yo] = await Promise.all([
    poliza === null
      ? Promise.resolve(null)
      : tx.selloCumplimiento.findUnique({
          where: { empresa_id_poliza_id: { empresa_id: panel.empresaId, poliza_id: poliza.id } },
          select: { estado: true, otorgado_en: true },
        }),
    cursoBase === null
      ? Promise.resolve([])
      : tx.matricula.findMany({
          where: { usuario_id: { in: ids }, curso_id: cursoBase.id, estado: 'aprobado' },
          select: { usuario_id: true, completado_en: true, nota_final: true },
          orderBy: { completado_en: 'asc' },
        }),
    tx.certificado.count({
      where: { usuario_id: { in: ids }, estado: { in: ['vigente', 'por_vencer'] } },
    }),
    tx.charla.findMany({
      where: { empresa_id: panel.empresaId, estado: 'cerrada' },
      select: {
        fecha: true,
        duracion_min: true,
        tipo: true,
        tema: true,
        capacitador: true,
        lista_firmada_key: true,
        curso: { select: { titulo: true } },
        responsable: { select: { nombres: true, apellido_paterno: true, apellido_materno: true } },
        asistentes: {
          select: {
            registrado_en: true,
            usuario: {
              select: {
                nombres: true,
                apellido_paterno: true,
                apellido_materno: true,
                tipo_documento: true,
                nro_documento: true,
                puesto: { select: { nombre: true } },
              },
            },
          },
          orderBy: { registrado_en: 'asc' },
        },
      },
      orderBy: { fecha: 'asc' },
    }),
    tx.solicitudAcceso.count({
      where: { empresa_id: panel.empresaId, estado: 'aprobada', inclusion_sctr: 'pendiente' },
    }),
    tx.usuario.findUnique({
      where: { id: usuarioId },
      select: { nombres: true, apellido_paterno: true, apellido_materno: true },
    }),
  ]);
  const recientes = charlas.filter((c) => enUltimos12Meses(c.fecha, hoy));
  const porUsuario = new Map(planilla.map((t) => [t.usuario_id, t]));
  const registros: RegistroCapacitacion[] = [];
  if (cursoBase !== null) {
    registros.push({
      titulo: cursoBase.titulo,
      tipo: 'induccion',
      tema: cursoBase.titulo,
      modalidad: 'Virtual',
      fecha: null,
      horas: horasDeCharla(cursoBase.duracion_min),
      capacitador: 'Escuela de Prevención FeSeguros',
      responsable: null,
      lista_firmada: null,
      asistentes: aprobadas.flatMap((m) => {
        const t = porUsuario.get(m.usuario_id);
        if (t === undefined || m.completado_en === null) return [];
        return [
          {
            nombre: nombreCompleto(t),
            documento: doc(t.tipo_documento, t.nro_documento),
            cargo: t.cargo,
            fecha: m.completado_en,
            nota: m.nota_final === null ? null : Number(m.nota_final),
            conformidad: `Virtual · DNI+PIN ${hora(m.completado_en)}`,
          },
        ];
      }),
    });
  }
  for (const c of recientes) {
    const responsable = [
      c.responsable.nombres,
      c.responsable.apellido_paterno,
      c.responsable.apellido_materno,
    ]
      .filter(Boolean)
      .join(' ');
    registros.push({
      titulo: c.tema,
      tipo: c.tipo,
      tema: c.tema,
      modalidad: `Charla · ${c.curso.titulo}`,
      fecha: c.fecha,
      horas: horasDeCharla(c.duracion_min),
      capacitador: c.capacitador,
      responsable,
      lista_firmada: c.lista_firmada_key !== null,
      asistentes: c.asistentes.map((a) => ({
        nombre: nombreCompleto(a.usuario),
        documento: doc(a.usuario.tipo_documento, a.usuario.nro_documento),
        cargo: a.usuario.puesto?.nombre ?? null,
        fecha: c.fecha,
        nota: null,
        conformidad: `Charla · registró ${responsable}`,
      })),
    });
  }
  const minutos =
    aprobadas.length * (cursoBase?.duracion_min ?? 0) +
    recientes.reduce((s, c) => s + c.duracion_min * c.asistentes.length, 0);
  return {
    marca: empresa.aseguradora.clave,
    empresa: { razon_social: empresa.razon_social, ruc: empresa.ruc ?? '' },
    poliza:
      poliza === null
        ? null
        : {
            numero: poliza.numero,
            vigencia_desde: poliza.vigencia_desde,
            vigencia_hasta: poliza.vigencia_hasta,
          },
    emitido: ahora,
    sello: sello?.estado === 'otorgado' ? { otorgado_en: sello.otorgado_en } : null,
    indicadores: {
      activados: pct.activados,
      total: pct.total,
      porcentaje: pct.porcentaje,
      en_charla: planilla.filter((t) => t.estado === 'charla').length,
      curso_base: cursoBase?.titulo ?? null,
      curso_base_aprobado: planilla.filter((t) => t.curso_base_aprobado).length,
      certificados_vigentes: certificados,
      horas: Math.round(minutos / 60),
      charlas: recientes.length,
    },
    registros,
    pendientes: {
      sin_activar: pct.total - pct.activados,
      inclusion_sctr: inclusion,
      sin_curso_base: planilla.filter(
        (t) => (t.estado === 'charla' || t.usuario_estado === 'activo') && !t.curso_base_aprobado,
      ).length,
    },
    responsable:
      yo === null
        ? ''
        : [yo.nombres, yo.apellido_paterno, yo.apellido_materno].filter(Boolean).join(' '),
  };
}

const marcaTipo = (tipo: TipoCharla): string =>
  TIPOS_CHARLA.map((t) => `${t === tipo ? '[X]' : '[ ]'} ${ETIQUETAS_TIPO_CHARLA[t]}`).join('  ');

/** PDF del reporte (prototipo «Reporte de Cumplimiento SUNAFIL»). */
export async function pdfCumplimiento(
  d: DatosCumplimiento,
): Promise<{ contenido: Buffer; textos: string[] }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Reporte de cumplimiento SST · ${d.empresa.razon_social}`);
  pdf.setLanguage('es-PE');
  pdf.setAuthor('NOVIT Learning');
  pdf.setCreator(textoDeMarca('Escuela de Prevención FeSeguros', marcaPorClave(d.marca)));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await logoDePdf(pdf, d.marca, LOGO_FESEGUROS_PNG_BASE64);
  const l = new Lienzo(pdf, normal, negrita, d.marca);
  const logoAlto = 26;
  logo.dibujar(l.pagina, {
    x: MARGEN,
    y: l.y - logoAlto,
    width: (logo.width / logo.height) * logoAlto,
    height: logoAlto,
  });
  l.textos.push(l.marca.nombre);
  l.y -= logoAlto + 14;
  const banda = 80;
  l.pagina.drawRectangle({
    x: MARGEN,
    y: l.y - banda,
    width: UTIL,
    height: banda,
    color: l.color(AZUL),
  });
  l.escribir('REPORTE DE CUMPLIMIENTO DE CAPACITACIÓN SST', MARGEN + 16, l.y - 20, {
    tam: 9,
    negrita: true,
    color: BLANCO,
  });
  l.escribir(d.empresa.razon_social, MARGEN + 16, l.y - 40, {
    tam: 16,
    negrita: true,
    color: BLANCO,
    ancho: UTIL - 150,
  });
  const linea = [
    `RUC ${d.empresa.ruc}`,
    d.poliza === null ? 'Sin póliza SCTR vigente' : `Póliza SCTR ${d.poliza.numero}`,
    d.poliza === null
      ? null
      : `Periodo: ${fechaDia(d.poliza.vigencia_desde)} – ${fechaDia(d.poliza.vigencia_hasta)}`,
    `Emitido: ${fechaCorta(d.emitido)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  l.escribir(linea, MARGEN + 16, l.y - 60, { tam: 8.5, color: BLANCO, ancho: UTIL - 150 });
  if (d.sello !== null) {
    const x = MARGEN + UTIL - 130;
    l.escribir('CAPACITACIÓN', x, l.y - 30, { tam: 9, negrita: true, color: BLANCO });
    l.escribir('SST AL DÍA', x, l.y - 42, { tam: 9, negrita: true, color: BLANCO });
    if (d.sello.otorgado_en !== null) {
      l.escribir(`FeSeguros · ${fechaCorta(d.sello.otorgado_en)}`, x, l.y - 56, {
        tam: 7.5,
        color: BLANCO,
      });
    }
  }
  l.y -= banda + 6;

  const i = d.indicadores;
  l.seccion('1. Indicadores');
  l.y -= 6;
  l.tabla(
    [
      { titulo: 'Indicador', ancho: 200 },
      { titulo: 'Valor', ancho: 90 },
      { titulo: 'Detalle', ancho: UTIL - 290 },
    ],
    [
      {
        celdas: [
          'Trabajadores activados',
          `${i.porcentaje} %`,
          `${i.activados} de ${i.total} (incluye ${i.en_charla} en charla)`,
        ],
        colores: [undefined, i.porcentaje >= 80 ? VERDE : AMBAR, undefined],
      },
      {
        celdas: [
          `${i.curso_base ?? 'Curso base'} aprobado`,
          i.total === 0 ? '—' : `${Math.round((i.curso_base_aprobado / i.total) * 100)} %`,
          `${i.curso_base_aprobado} de ${i.total}`,
        ],
      },
      { celdas: ['Certificados vigentes', String(i.certificados_vigentes), 'vigencia 1 año'] },
      {
        celdas: [
          'Horas de capacitación',
          `${i.horas} h`,
          `incluye ${i.charlas} ${i.charlas === 1 ? 'charla' : 'charlas'}`,
        ],
      },
    ],
  );
  l.y -= 6;
  l.parrafo(ACLARACION_SELLO, MARGEN, UTIL, 8.5, GRIS);

  l.seccion('2. Registro de inducción, capacitación, entrenamiento y simulacros de emergencia');
  l.y -= 6;
  l.parrafo(
    'Estructura del registro obligatorio de la Ley 29783 y su reglamento. Un registro por curso o charla.',
    MARGEN,
    UTIL,
    8.5,
    GRIS,
  );
  if (d.registros.length === 0)
    l.parrafo('Aún no hay capacitaciones registradas.', MARGEN, UTIL, 9);
  for (const r of d.registros) {
    l.reservar(140);
    l.y -= 10;
    l.escribir(r.titulo, MARGEN, l.y, { tam: 10.5, negrita: true, ancho: UTIL - 110 });
    if (r.lista_firmada === false) {
      l.escribir(SIN_LISTA_FIRMADA, MARGEN + UTIL - l.ancho(SIN_LISTA_FIRMADA, 8.5, true), l.y, {
        tam: 8.5,
        negrita: true,
        color: AMBAR,
      });
    }
    l.y -= 14;
    const datos: [string, string][] = [
      ['Razón social', `${d.empresa.razon_social} · N.° trabajadores ${i.total}`],
      ['Tipo', marcaTipo(r.tipo)],
      ['Tema', r.tema],
      ['Modalidad', r.modalidad],
      [
        'Fecha · Horas',
        `${r.fecha === null ? 'Según cada trabajador' : fechaCorta(r.fecha)} · ${r.horas}`,
      ],
      ['Capacitador', r.capacitador],
      ...(r.responsable === null ? [] : ([['Responsable', r.responsable]] as [string, string][])),
    ];
    for (const [k, v] of datos) {
      l.escribir(k, MARGEN, l.y, { tam: 8.5, negrita: true, color: GRIS });
      l.escribir(v, MARGEN + 90, l.y, { tam: 8.5, ancho: UTIL - 90 });
      l.y -= 12;
    }
    l.y -= 4;
    l.tabla(
      [
        { titulo: 'N.°', ancho: 26 },
        { titulo: 'Apellidos y nombres', ancho: 150 },
        { titulo: 'Documento', ancho: 70 },
        { titulo: 'Cargo', ancho: 70 },
        { titulo: 'Fecha', ancho: 60 },
        { titulo: 'Nota', ancho: 34 },
        { titulo: 'Conformidad', ancho: UTIL - 410 },
      ],
      r.asistentes.length === 0
        ? [{ celdas: ['', 'Sin asistentes todavía', '', '', '', '', ''] }]
        : r.asistentes.map((a, n) => ({
            celdas: [
              String(n + 1),
              a.nombre,
              a.documento,
              a.cargo ?? '—',
              fechaCorta(a.fecha),
              a.nota === null ? '—' : String(a.nota),
              a.conformidad,
            ],
          })),
    );
  }
  l.y -= 4;
  l.parrafo(
    'Conformidad virtual: el trabajador acepta con su DNI + PIN; se guardan fecha, hora, IP y dispositivo. Conformidad en charla: el supervisor registra la asistencia por documento en la plataforma.',
    MARGEN,
    UTIL,
    8,
    GRIS,
  );

  l.seccion('3. Pendientes');
  l.y -= 6;
  const p = d.pendientes;
  for (const t of [
    `${p.sin_activar} ${p.sin_activar === 1 ? 'trabajador' : 'trabajadores'} en planilla aún no activan su cuenta (lista en el panel de activación).`,
    `${p.inclusion_sctr} ${p.inclusion_sctr === 1 ? 'solicitud' : 'solicitudes'} de acceso aprobadas de personas fuera de planilla: pendiente su inclusión en la póliza SCTR.`,
    `${p.sin_curso_base} ${p.sin_curso_base === 1 ? 'trabajador' : 'trabajadores'} activados o en charla sin aprobar aún ${i.curso_base ?? 'el curso base'}.`,
  ]) {
    l.parrafo(`· ${t}`, MARGEN, UTIL, 9);
  }
  l.y -= 12;
  l.reservar(40);
  l.escribir(`Responsable del registro: ${d.responsable}`, MARGEN, l.y, { tam: 9, negrita: true });
  l.y -= 13;
  l.escribir(
    `Generado por Escuela de Prevención FeSeguros · ${fechaCorta(d.emitido)} ${hora(d.emitido)}`,
    MARGEN,
    l.y,
    {
      tam: 8.5,
      color: GRIS,
    },
  );
  for (const pagina of pdf.getPages()) {
    l.pagina = pagina;
    l.escribir(
      'FeSeguros · Escuela de Prevención · Plataforma operada por NOVIT Learning',
      MARGEN,
      MARGEN - 14,
      {
        tam: 7.5,
        color: GRIS,
      },
    );
  }
  return { contenido: Buffer.from(await pdf.save()), textos: l.textos };
}

/** Excel del reporte: hoja «Resumen» y hoja «Registro» con un asistente por fila. */
export async function excelCumplimiento(d: DatosCumplimiento): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'NOVIT Learning';
  const resumen = libro.addWorksheet('Resumen');
  const i = d.indicadores;
  const filas: (string | number)[][] = [
    ['Reporte de cumplimiento de capacitación SST'],
    ['Razón social', d.empresa.razon_social],
    ['RUC', d.empresa.ruc],
    ['Póliza SCTR', d.poliza?.numero ?? 'Sin póliza vigente'],
    ['Emitido', fechaCorta(d.emitido)],
    ['Sello «Capacitación SST al día»', d.sello === null ? 'No otorgado' : 'Otorgado'],
    [],
    ['Trabajadores activados (%)', i.porcentaje],
    ['Activados', i.activados],
    ['En la planilla', i.total],
    ['En charla', i.en_charla],
    [`${i.curso_base ?? 'Curso base'} aprobado`, i.curso_base_aprobado],
    ['Certificados vigentes', i.certificados_vigentes],
    ['Horas de capacitación', i.horas],
    [],
    ['Sin activar', d.pendientes.sin_activar],
    ['Inclusión SCTR pendiente', d.pendientes.inclusion_sctr],
    ['Sin aprobar el curso base', d.pendientes.sin_curso_base],
    [],
    [ACLARACION_SELLO],
    ['Plataforma operada por NOVIT Learning'],
  ];
  for (const f of filas) resumen.addRow(f);
  resumen.getRow(1).font = { bold: true, size: 13 };
  resumen.getColumn(1).width = 38;
  resumen.getColumn(2).width = 40;
  const hoja = libro.addWorksheet('Registro');
  const columnas = [
    'Registro',
    'Tipo',
    'Tema',
    'Modalidad',
    'Horas',
    'Capacitador',
    'Responsable',
    'Lista firmada',
    'Apellidos y nombres',
    'Documento',
    'Cargo',
    'Fecha',
    'Nota',
    'Conformidad',
  ];
  const enc = hoja.addRow(columnas);
  enc.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B3A4B' } };
  });
  for (const r of d.registros) {
    for (const a of r.asistentes) {
      hoja.addRow([
        r.titulo,
        ETIQUETAS_TIPO_CHARLA[r.tipo],
        r.tema,
        r.modalidad,
        r.horas,
        r.capacitador,
        r.responsable ?? '',
        r.lista_firmada === null ? 'No aplica' : r.lista_firmada ? 'Sí' : SIN_LISTA_FIRMADA,
        a.nombre,
        a.documento,
        a.cargo ?? '',
        fechaCorta(a.fecha),
        a.nota ?? '',
        a.conformidad,
      ]);
    }
  }
  hoja.columns.forEach((c) => {
    c.width = 20;
  });
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
  libroDeMarca(libro, d.marca);
  return Buffer.from(await libro.xlsx.writeBuffer());
}
