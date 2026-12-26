import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializarSemilla } from '../pruebas/semilla.js';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  crearClientePrisma,
  type PrismaClient,
} from '../index.js';
import { EMPRESA } from './datos-etapa-0.js';
import {
  CARLOS_ASEGURADORA,
  DNI,
  LEADS,
  PLANTILLAS_ETAPA_4,
  PLANTILLAS_HU_S01,
  PLANTILLAS_T79,
  PLANTILLAS_T135,
  PLANTILLAS_T143,
  PLANTILLAS_T160,
  PLANTILLAS_T170,
} from './datos-etapa-4.js';
import { cargarSemillaEtapa0, type ClienteTransaccion } from './semilla.js';
import { cargarSemillaEtapa1 } from './semilla-etapa-1.js';
import { cargarSemillaEtapa2 } from './semilla-etapa-2.js';
import { cargarSemillaEtapa3 } from './semilla-etapa-3.js';
import { cargarSemillaEtapa4 } from './semilla-etapa-4.js';

// Carga real de la semilla de la etapa 4 (#262) sobre las de las etapas 0 a 3, dos veces, en una
// transacción que se deshace: comunidades con su membresía (RN-COM-09), contenido de los 5 tipos,
// moderación (CP-COM-15), puntos y ranking (RN-LOG-07, RN-COM-10), leads (CP-LEA-04, CP-LEA-07);
// idempotente y sin cambiar las cifras de las etapas 1 a 3.

class Deshacer extends Error {}

const TABLAS = [
  'usuario',
  'empresa',
  'matricula',
  'certificado',
  'poliza_sctr',
  'planilla_trabajador',
  'comunidad',
  'miembro_comunidad',
  'publicacion',
  'comentario',
  'reaccion',
  'voto_encuesta',
  'asistencia_evento',
  'lectura_anuncio',
  'reporte_contenido',
  'registro_puntos',
  'lead',
  'lead_nota',
  'plantilla_mensaje',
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
    SELECT c.nombre, u.nro_documento, m.rol::text
    FROM miembro_comunidad m JOIN comunidad c ON c.id = m.comunidad_id JOIN usuario u ON u.id = m.usuario_id
    UNION ALL
    SELECT p.texto, p.estado::text, p.resuelta::text FROM publicacion p
    UNION ALL
    SELECT l.email, l.estado::text, coalesce(l.empresa_existente_id::text, l.empresa_id::text, '') FROM lead l
    ORDER BY 1, 2, 3`);
}

describe('Carga de la semilla de la etapa 4 en PostgreSQL (#262)', { timeout: 600_000 }, () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('RN-COM-09 y RN-LOG-07: comunidades, contenido, puntos y leads; la segunda carga no cambia nada', async () => {
    const ahora = new Date('2026-12-15T15:00:00Z');
    let fin: unknown;
    try {
      await cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          await cargarSemillaEtapa0(tx);
          await cargarSemillaEtapa1(tx);
          await cargarSemillaEtapa2(tx);
          await cargarSemillaEtapa3(tx);
          const antes = await contar(tx);
          const resumen = await cargarSemillaEtapa4(tx, ahora);
          const primera = await contar(tx);
          const huellaPrimera = await huella(tx);

          // Las cargas de las etapas 1 a 3 rehacen sus filas; la de la etapa 4 no duplica puntos.
          await cargarSemillaEtapa1(tx);
          await cargarSemillaEtapa2(tx);
          await cargarSemillaEtapa3(tx);
          await cargarSemillaEtapa4(tx, ahora);
          expect(await contar(tx)).toEqual(primera);
          expect(await huella(tx)).toEqual(huellaPrimera);

          for (const t of [
            'matricula',
            'certificado',
            'poliza_sctr',
            'planilla_trabajador',
          ] as const) {
            expect(primera[t], t).toBe(antes[t]);
          }
          // A lo sumo una empresa más (la del lead convertido, RN-LEA-04) y un usuario más (Carlos,
          // CP-LEA-07); cero si la base ya tenía la semilla.
          expect(primera.empresa - antes.empresa).toBeLessThanOrEqual(1);
          expect(primera.usuario - antes.usuario).toBeLessThanOrEqual(1);
          expect(resumen).toMatchObject({
            comunidades: 5,
            publicaciones: 12,
            ocultas: 3,
            leads: LEADS.length,
            plantillas:
              PLANTILLAS_ETAPA_4.length +
              PLANTILLAS_HU_S01.length +
              PLANTILLAS_T79.length +
              PLANTILLAS_T135.length +
              PLANTILLAS_T143.length +
              PLANTILLAS_T160.length +
              PLANTILLAS_T170.length,
          });

          const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
          const miembros = async (nombre: string) =>
            (
              await tx.miembroComunidad.findMany({
                where: { comunidad: { empresa_id: empresa.id, nombre } },
                select: {
                  rol: true,
                  usuario: { select: { nro_documento: true, sede_id: true, estado: true } },
                },
              })
            ).map((m) => ({
              dni: m.usuario.nro_documento,
              rol: m.rol,
              sede: m.usuario.sede_id,
              estado: m.usuario.estado,
            }));

          // RN-COM-09: la abierta tiene a todos los activos o bloqueados, sin la admin.
          const activos = await tx.usuario.count({
            where: {
              empresa_id: empresa.id,
              eliminado_en: null,
              estado: { in: ['activo', 'bloqueado'] },
              roles: { none: { rol: { clave: 'admin_empresa' } } },
            },
          });
          const tema = await miembros('Seguridad en planta');
          expect(tema).toHaveLength(activos);
          expect(tema.map((m) => m.dni)).not.toContain(DNI.maria);
          expect(tema.filter((m) => m.rol === 'moderador').map((m) => m.dni)).toEqual([DNI.norma]);
          // La de sede, a los de esa sede (con la supervisora); los pre_matriculados no.
          const lima = await tx.sede.findFirstOrThrow({
            where: { empresa_id: empresa.id, nombre: 'Planta Lima' },
          });
          const deLima = await miembros('Planta Lima');
          expect(deLima.every((m) => m.sede === lima.id && m.estado === 'activo')).toBe(true);
          expect(deLima.map((m) => m.dni)).toContain(DNI.rosa);
          expect((await miembros('Brigada de emergencias')).map((m) => m.dni).sort()).toEqual(
            [DNI.luis, DNI.ana, DNI.juan].sort(),
          );
          expect((await miembros('Trabajos en altura')).length).toBeGreaterThan(0);

          // Una pregunta resuelta con su mejor respuesta y 3 ocultas con 3 reportes cada una.
          const resuelta = await tx.publicacion.findFirstOrThrow({
            where: { resuelta: true, comunidad: { empresa_id: empresa.id } },
            include: { mejor_respuesta: true },
          });
          expect(resuelta.mejor_respuesta?.publicacion_id).toBe(resuelta.id);
          const ocultas = await tx.publicacion.findMany({
            // Solo las de la empresa de la semilla: otras pruebas comparten la base (HU-T09 #87).
            where: { estado: 'oculta', comunidad: { empresa_id: empresa.id } },
            select: { _count: { select: { reportes: true } } },
          });
          expect(ocultas.map((o) => o._count.reportes)).toEqual([3, 3, 3]);

          // RN-LOG-07 y RN-COM-10: puntos de lecciones y cursos y un ranking con 10 personas.
          const porMotivo = await tx.registroPuntos.groupBy({
            by: ['motivo'],
            where: { usuario: { empresa_id: empresa.id } },
            _count: true,
          });
          expect(porMotivo.map((m) => m.motivo).sort()).toEqual([
            'comunidad',
            'curso_aprobado',
            'leccion',
          ]);
          await aplicarAlcance(tx, CONTEXTO_SISTEMA);
          const ranking = await tx.$queryRaw<{ puntos: number }[]>`
            SELECT puntos FROM comunidad_ranking(${empresa.id}::uuid, ${ahora})`;
          await tx.$executeRawUnsafe('RESET ROLE');
          expect(ranking).toHaveLength(10);
          expect(ranking[0]?.puntos).toBeGreaterThanOrEqual(30);

          // CP-LEA-04 y CP-LEA-07.
          const cliente = await tx.lead.findFirstOrThrow({ where: { ruc: EMPRESA.ruc } });
          expect(cliente.empresa_existente_id).toBe(empresa.id);
          const carlos = await tx.usuario.findFirstOrThrow({
            where: { nro_documento: CARLOS_ASEGURADORA.nro_documento, empresa_id: null },
            include: { roles: { include: { rol: true } } },
          });
          expect(carlos.roles.map((r) => r.rol.clave)).toEqual(['admin_aseguradora']);
          expect(await tx.lead.count({ where: { asesor_id: carlos.id } })).toBe(2);
          const convertido = await tx.lead.findFirstOrThrow({
            where: { estado: 'convertido' },
            include: { empresa: true },
          });
          expect(convertido.empresa).toMatchObject({ origen: 'lead', estado: 'activa' });
          throw new Deshacer();
        },
        { timeout: 580_000 },
      );
    } catch (e) {
      fin = e;
    }
    if (!(fin instanceof Deshacer)) throw fin;
  });
});
