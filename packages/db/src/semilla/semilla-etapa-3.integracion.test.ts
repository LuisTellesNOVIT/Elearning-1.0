import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializarSemilla } from '../pruebas/semilla.js';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { EMPRESA } from './datos-etapa-0.js';
import {
  ACTIVADOS_O_EN_CHARLA,
  CORREO_CUADRILLA,
  DOCUMENTOS_FUERA_DE_PLANILLA,
  ENLACE,
  PLANILLA_TOTAL,
  PLANTILLAS_ETAPA_3,
  POLIZA,
  PORCENTAJE_ACTIVACION,
} from './datos-etapa-3.js';
import { cargarSemillaEtapa0, type ClienteTransaccion } from './semilla.js';
import { cargarSemillaEtapa1 } from './semilla-etapa-1.js';
import { cargarSemillaEtapa2 } from './semilla-etapa-2.js';
import { cargarSemillaEtapa3 } from './semilla-etapa-3.js';

// Carga real de la semilla de la etapa 3 (#223) sobre las de las etapas 0 a 2, dos veces, en una
// transacción que se deshace: póliza, enlace ANDINA, planilla de 40 con 31 activados o en charla
// (78 %, CP-ACT-14), solicitudes, charla, ruta y encuesta; idempotente y sin cambiar las cifras de las
// etapas 1 y 2 (247 matrículas, 168 certificados).

class Deshacer extends Error {}

const TABLAS = [
  'usuario',
  'matricula',
  'certificado',
  'recertificacion',
  'intento',
  'poliza_sctr',
  'planilla_trabajador',
  'enlace_activacion',
  'activacion',
  'solicitud_acceso',
  'charla',
  'charla_asistente',
  'sello_cumplimiento',
  'ruta',
  'ruta_curso',
  'ruta_asignacion',
  'categoria_evaluacion',
  'encuesta',
  'pregunta_encuesta',
  'envio_encuesta',
  'respuesta_encuesta',
  'respuesta_item',
  'plantilla_mensaje',
  'integracion',
] as const;

type Conteo = Record<(typeof TABLAS)[number], number>;

async function contar(tx: ClienteTransaccion): Promise<Conteo> {
  const conteo = {} as Conteo;
  for (const tabla of TABLAS) {
    const [fila] = await tx.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM "${tabla}"`,
    );
    conteo[tabla] = fila?.n ?? -1;
  }
  return conteo;
}

async function huella(tx: ClienteTransaccion): Promise<unknown> {
  return tx.$queryRawUnsafe(`
    SELECT u.nro_documento, u.estado::text, u.email, u.pin_hash, pt.alta_en, pt.baja_en,
           a.paso::text AS paso, ca.registrado_en
    FROM planilla_trabajador pt JOIN usuario u ON u.id = pt.usuario_id
    LEFT JOIN activacion a ON a.usuario_id = u.id
    LEFT JOIN charla_asistente ca ON ca.usuario_id = u.id
    ORDER BY u.nro_documento`);
}

describe('Carga de la semilla de la etapa 3 en PostgreSQL (#223)', { timeout: 300_000 }, () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('CP-ACT-14: 40 en planilla y 31 activados o en charla (78 %), enlace ANDINA, ruta y encuesta; la segunda carga no cambia nada', async () => {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          await cargarSemillaEtapa0(tx);
          await cargarSemillaEtapa1(tx);
          await cargarSemillaEtapa2(tx);
          const antes = await contar(tx);
          const resumen = await cargarSemillaEtapa3(tx);
          const primera = await contar(tx);
          const huellaPrimera = await huella(tx);

          await cargarSemillaEtapa3(tx);
          expect(await contar(tx)).toEqual(primera);
          expect(await huella(tx)).toEqual(huellaPrimera);

          // Las cifras de las etapas 1 y 2 no cambian.
          for (const t of ['matricula', 'certificado', 'recertificacion', 'intento'] as const) {
            expect(primera[t], t).toBe(antes[t]);
          }
          const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
          expect(await tx.certificado.count({ where: { empresa_id: empresa.id } })).toBe(168);

          expect(resumen).toMatchObject({
            planilla: PLANILLA_TOTAL,
            activados_o_en_charla: ACTIVADOS_O_EN_CHARLA,
            porcentaje: PORCENTAJE_ACTIVACION,
          });

          // Póliza y enlace (07 §17, RN-ACT-02).
          const poliza = await tx.polizaSctr.findUniqueOrThrow({
            where: { numero: POLIZA.numero },
          });
          expect(poliza).toMatchObject({
            empresa_id: empresa.id,
            estado: 'vigente',
            trabajadores_planilla: 40,
          });
          expect(poliza.vigencia_desde.toISOString().slice(0, 10)).toBe('2026-01-01');
          expect(poliza.vigencia_hasta.toISOString().slice(0, 10)).toBe('2026-12-31');
          const enlace = await tx.enlaceActivacion.findUniqueOrThrow({
            where: { codigo: ENLACE.codigo },
          });
          expect(enlace).toMatchObject({
            empresa_id: empresa.id,
            poliza_id: poliza.id,
            url: 'https://escuela.fesegurosperu.com/a/ANDINA',
            activo: true,
          });

          // RN-ACT-13 (decisión #34) a la fecha de corte: activados (activo o bloqueado) o en una
          // charla cerrada de los últimos 12 meses, sin contar dos veces; @novit/reglas lo calcula
          // igual (porcentajeActivacion, CP-ACT-14).
          const planilla = await tx.planillaTrabajador.findMany({
            where: { poliza_id: poliza.id },
            select: { usuario_id: true, baja_en: true, usuario: { select: { estado: true } } },
          });
          const asistencias = await tx.charlaAsistente.findMany({
            where: { charla: { empresa_id: empresa.id } },
            select: { usuario_id: true, charla: { select: { estado: true, fecha: true } } },
          });
          const desde = Date.parse('2025-12-04T00:00:00Z');
          const enCharla = new Set(
            asistencias
              .filter((a) => a.charla.estado === 'cerrada' && a.charla.fecha.getTime() > desde)
              .map((a) => a.usuario_id),
          );
          const activados = planilla.filter(
            (p) =>
              p.baja_en === null &&
              (['activo', 'bloqueado'].includes(p.usuario.estado) || enCharla.has(p.usuario_id)),
          ).length;
          expect([activados, planilla.length, poliza.trabajadores_planilla]).toEqual([31, 40, 40]);
          expect(Math.round((activados / poliza.trabajadores_planilla) * 100)).toBe(78);
          const sello = await tx.selloCumplimiento.findFirstOrThrow({
            where: { poliza_id: poliza.id },
          });
          expect(sello.estado).toBe('en_progreso');
          expect(Number(sello.pct_activacion)).toBe(78);

          // Datos de los casos: Juan (CP-ACT-01/03), Rosa Díaz (CP-ACT-09), 70123456 (CP-ACT-10).
          const juan = await tx.usuario.findFirstOrThrow({
            where: { empresa_id: empresa.id, nro_documento: '45781236' },
            include: { activacion: true, planillas: true },
          });
          expect(juan).toMatchObject({
            nombres: 'Juan Alberto',
            apellido_paterno: 'Quispe',
            apellido_materno: 'Mamani',
            estado: 'pre_matriculado',
            origen: 'emifast',
            email: null,
            celular: null,
            activacion: null,
          });
          expect(juan.planillas).toHaveLength(1);
          expect(await tx.charlaAsistente.count({ where: { usuario_id: juan.id } })).toBe(0);
          const rosa = await tx.usuario.findFirstOrThrow({
            where: { empresa_id: empresa.id, nro_documento: '49242600' },
            include: { planillas: true },
          });
          expect(rosa.estado).toBe('activo');
          expect(rosa.planillas).toHaveLength(1);
          expect(
            await tx.usuario.count({
              where: { nro_documento: { in: [...DOCUMENTOS_FUERA_DE_PLANILLA] } },
            }),
          ).toBe(0);
          // CP-ACT-06: el correo de la cuadrilla ya está verificado en 2 cuentas.
          expect(
            await tx.usuario.count({
              where: { email: CORREO_CUADRILLA, correo_verificado_en: { not: null } },
            }),
          ).toBe(2);

          // Solicitudes: una pendiente y una aprobada con inclusión pendiente (RN-ACT-09 a RN-ACT-11).
          const solicitudes = await tx.solicitudAcceso.findMany({
            where: { empresa_id: empresa.id },
            include: { usuario: { include: { activacion: true, planillas: true } } },
            orderBy: { creado_en: 'asc' },
          });
          expect(solicitudes.map((s) => [s.estado, s.inclusion_sctr])).toEqual([
            ['aprobada', 'pendiente'],
            ['pendiente', 'no_aplica'],
          ]);
          expect(solicitudes[0]?.usuario).toMatchObject({
            estado: 'pre_matriculado',
            origen: 'solicitud',
            activacion: { canal_origen: 'solicitud', paso: 'pin' },
            planillas: [],
          });
          expect(solicitudes.map((s) => s.nro_documento)).not.toContain('70123456');
          const charlas = await tx.charla.findMany({ where: { empresa_id: empresa.id } });
          expect(charlas.map((c) => [c.estado, c.tipo])).toEqual([['cerrada', 'induccion']]);

          // Ruta «Inducción operativa» (CP-EMI-02, CP-RUT-04).
          const ruta = await tx.ruta.findFirstOrThrow({
            where: { empresa_id: empresa.id, nombre: 'Inducción operativa' },
            include: {
              cursos: { include: { curso: true, prerrequisito: true }, orderBy: { orden: 'asc' } },
              asignaciones: true,
            },
          });
          expect(ruta.estado).toBe('activa');
          expect(ruta.cursos.map((c) => [c.curso.codigo, c.prerrequisito?.codigo ?? null])).toEqual(
            [
              ['SST', null],
              ['ALT', 'SST'],
            ],
          );
          const electricista = await tx.puesto.findFirstOrThrow({
            where: { empresa_id: empresa.id, nombre: 'Electricista' },
          });
          expect(ruta.asignaciones.map((a) => [a.tipo, a.objetivo_id])).toEqual([
            ['puesto', electricista.id],
          ]);

          // Encuesta activa (P-115 #214, RN-ENC-01): 5 categorías, 5 preguntas e indicadores.
          const encuesta = await tx.encuesta.findFirstOrThrow({
            where: { empresa_id: empresa.id, activa: true },
            include: { preguntas: { include: { categoria: true } }, envios: true },
          });
          expect(encuesta.preguntas.map((p) => p.categoria.nombre).sort()).toEqual(
            [
              'Aplicación en el trabajo',
              'Contenido',
              'Instructor',
              'Plataforma',
              'Satisfacción general',
            ].sort(),
          );
          expect(encuesta.preguntas.filter((p) => p.tipo_respuesta === 'nps')).toHaveLength(1);
          const respondidos = encuesta.envios.filter((e) => e.estado === 'respondido').length;
          expect([encuesta.envios.length, respondidos]).toEqual([34, 25]);
          expect(Math.round((respondidos / encuesta.envios.length) * 100)).toBe(74);
          const items = await tx.respuestaItem.findMany({
            where: { respuesta: { envio: { encuesta_id: encuesta.id } } },
            include: { pregunta: true },
          });
          // RN-ENC-10: NPS = % promotores − % detractores. RN-ENC-09: promedio sobre 5.
          const nps = items.filter((i) => i.pregunta.tipo_respuesta === 'nps').map((i) => i.valor);
          const promotores = nps.filter((v) => v >= 9).length;
          const detractores = nps.filter((v) => v <= 6).length;
          expect(Math.round(((promotores - detractores) / nps.length) * 100)).toBe(72);
          const porCategoria = new Map<string, number[]>();
          for (const i of items) {
            const escala = i.pregunta.tipo_respuesta === 'nps' ? 10 : 5;
            const lista = porCategoria.get(i.pregunta.categoria_id) ?? [];
            lista.push(i.valor / escala);
            porCategoria.set(i.pregunta.categoria_id, lista);
          }
          // Con un decimal, como la pantalla: 4.5 en cada categoría.
          for (const lista of porCategoria.values()) {
            expect((lista.reduce((a, b) => a + b, 0) / lista.length) * 5).toBeCloseTo(4.5, 1);
          }

          // Plantillas de la etapa 3: las de WhatsApp, inactivas (#31).
          const plantillas = await tx.plantillaMensaje.findMany({
            where: { clave: { in: PLANTILLAS_ETAPA_3.map((p) => p.clave) } },
          });
          expect(plantillas).toHaveLength(PLANTILLAS_ETAPA_3.length);
          expect(plantillas.filter((p) => p.canal === 'whatsapp' && p.activa)).toEqual([]);
          // Emifast de FeSeguros con client_id de prueba y sin secretos (RN-INT-02).
          const emifast = await tx.integracion.findFirstOrThrow({
            where: { tipo: 'emifast', aseguradora: { ruc: { not: '' } } },
          });
          expect(emifast.config).toMatchObject({ client_id: 'emifast-feseguros-pruebas' });
          expect(emifast.secretos_cifrados).toHaveLength(0);
          expect(emifast.activa).toBe(false);

          throw new Deshacer();
        },
        { timeout: 300_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  });
});
