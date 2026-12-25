import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CURSOS_EN_PARTES } from './datos-partes.js';
import { HUELLAS_ANTERIORES } from './huellas-bancos.js';
import { cargarSemilla } from './index.js';
import { LECCIONES_ANTERIORES, VIDEOS_REPETIDOS } from './huellas-lecciones.js';
import { VIDEOS } from './datos-videos.js';
import { guardarRecurso } from './semilla-videos.js';
import { VIDEOS_PROPIOS } from './videos-propios.js';
import { reorganizarCurso } from './semilla-partes.js';
import { huellaPregunta, huellaTexto, revisarCurso } from './semilla-revision.js';

// T-145 (#578) y T-148 (#581): la revisión reemplaza solo lo que sigue como lo cargó la semilla. La
// base de prueba ya nace con los textos nuevos: se le ponen textos «anteriores» conocidos.

class Deshacer extends Error {}

describe('Revisión de exámenes y lecciones cargados (T-145, T-148, RN-CUR-05, RN-BAN-06)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('retira solo lo anterior, respeta lo editado y deja pendiente la lección cambiada', async () => {
    const clave = 'RCP|[MUESTRA] Lectura: Protege, avisa y socorre';
    const huellasAntes = HUELLAS_ANTERIORES.RCP;
    const leccionAntes = LECCIONES_ANTERIORES[clave];
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const rcp = CURSOS_EN_PARTES.find((c) => c.codigo === 'RCP');
        if (!rcp) throw new Error('Falta RCP.');
        await reorganizarCurso(tx, rcp);
        const donde = { codigo: 'RCP', empresa_id: null } as const;
        const curso = await tx.curso.findFirstOrThrow({
          where: donde,
          include: {
            banco: { include: { preguntas: { include: { alternativas: true } } } },
            modulos: { include: { lecciones: true } },
            matriculas: true,
          },
        });
        // Recién cargado ya está al día.
        expect((await revisarCurso(tx, 'RCP')).accion).toBe('al_dia');

        // Una pregunta con el texto anterior y otra que NOVIT editó.
        const [vieja, editada] = curso.banco?.preguntas ?? [];
        if (!vieja || !editada) throw new Error('Faltan preguntas.');
        const alternativas = [...vieja.alternativas].sort((a, b) => a.letra.localeCompare(b.letra));
        const enunciado = '[MUESTRA] Texto anterior de la pregunta';
        await tx.pregunta.update({ where: { id: vieja.id }, data: { enunciado } });
        await tx.pregunta.update({
          where: { id: editada.id },
          data: { enunciado: 'Pregunta que NOVIT editó' },
        });
        (HUELLAS_ANTERIORES as Record<string, string>).RCP = huellaPregunta({
          tipo: vieja.tipo,
          enunciado,
          alternativas: alternativas.map((a) => a.texto),
          correctas: alternativas.flatMap((a, i) => (a.es_correcta ? [i] : [])),
        });
        // Una lección con el texto anterior, completada por una matrícula abierta y una terminada.
        const leccion = curso.modulos
          .flatMap((m) => m.lecciones)
          .find((l) => clave.endsWith(l.titulo));
        const abierta = curso.matriculas.find((m) => m.estado === 'en_curso');
        const terminada = curso.matriculas.find((m) => m.estado === 'aprobado');
        if (!leccion || !abierta || !terminada) throw new Error('Faltan datos.');
        await tx.leccion.update({
          where: { id: leccion.id },
          data: { contenido_texto: '<p>Texto anterior</p>' },
        });
        (LECCIONES_ANTERIORES as Record<string, string>)[clave] =
          huellaTexto('<p>Texto anterior</p>');
        for (const matricula_id of [abierta.id, terminada.id]) {
          await tx.progresoLeccion.upsert({
            where: { matricula_id_leccion_id: { matricula_id, leccion_id: leccion.id } },
            create: { matricula_id, leccion_id: leccion.id, estado: 'completada', pct_visto: 100 },
            update: { estado: 'completada' },
          });
        }

        const r = await revisarCurso(tx, 'RCP');
        expect(r).toMatchObject({
          accion: 'actualizado',
          preguntas_retiradas: 1,
          preguntas_propias: 1,
          lecciones: 1,
          avances_pendientes: 1,
        });
        expect(r.respaldo).not.toBeNull();
        const viejaDespues = await tx.pregunta.findUniqueOrThrow({ where: { id: vieja.id } });
        expect(viejaDespues.eliminado_en).not.toBeNull();
        const editadaDespues = await tx.pregunta.findUniqueOrThrow({ where: { id: editada.id } });
        expect(editadaDespues.eliminado_en).toBeNull();
        const leccionDespues = await tx.leccion.findUniqueOrThrow({ where: { id: leccion.id } });
        expect(leccionDespues.contenido_texto).toContain('5 golpes en la espalda');
        expect(leccionDespues.hash_contenido).toBe(leccion.hash_contenido);
        const avances = await tx.progresoLeccion.findMany({ where: { leccion_id: leccion.id } });
        expect(avances.some((a) => a.matricula_id === abierta.id)).toBe(false);
        expect(avances.some((a) => a.matricula_id === terminada.id)).toBe(true);
        const cursoDespues = await tx.curso.findUniqueOrThrow({ where: { id: curso.id } });
        expect(cursoDespues.version).toBe(curso.version + 1);
        const finalizada = await tx.matricula.findUniqueOrThrow({ where: { id: terminada.id } });
        expect(finalizada).toEqual(terminada);
        // Repetir no cambia nada.
        expect((await revisarCurso(tx, 'RCP')).accion).toBe('al_dia');
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    try {
      await expect(prueba).rejects.toBeInstanceOf(Deshacer);
    } finally {
      (HUELLAS_ANTERIORES as Record<string, string>).RCP = huellasAntes ?? '';
      (LECCIONES_ANTERIORES as Record<string, string>)[clave] = leccionAntes ?? '';
    }
  }, 150_000);

  it('T-158: cambia el video repetido por el propio, solo si nadie lo editó', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const inc = CURSOS_EN_PARTES.find((c) => c.codigo === 'INC');
        const evac = VIDEOS.find((v) => v.s3_key === VIDEOS_REPETIDOS.INC?.s3_key);
        if (!inc || !evac) throw new Error('Falta INC.');
        await reorganizarCurso(tx, inc);
        const propio = VIDEOS_PROPIOS.humo;
        const leccion = await tx.leccion.findFirstOrThrow({
          where: { titulo: propio.leccion, modulo: { curso: { codigo: 'INC', empresa_id: null } } },
        });
        expect((await revisarCurso(tx, 'INC')).accion).toBe('al_dia');

        // Como estaba antes: el video de evacuación. Con otro título, NOVIT la editó y se respeta.
        const recurso_id = await guardarRecurso(tx, evac);
        const poner = (titulo: string) =>
          tx.leccion.update({ where: { id: leccion.id }, data: { titulo, recurso_id } });
        await poner('Video que NOVIT editó');
        expect((await revisarCurso(tx, 'INC')).accion).toBe('al_dia');
        await poner(VIDEOS_REPETIDOS.INC?.leccion ?? '');
        expect(await revisarCurso(tx, 'INC')).toMatchObject({
          accion: 'actualizado',
          lecciones: 1,
        });
        const despues = await tx.leccion.findUniqueOrThrow({
          where: { id: leccion.id },
          include: { recurso: { include: { subtitulos: true } } },
        });
        expect(despues.titulo).toBe(propio.leccion);
        expect(despues.hash_contenido).toBe(leccion.hash_contenido);
        expect(despues.recurso?.s3_key).toBe(propio.s3_key);
        expect(despues.recurso?.subtitulos[0]?.vtt_key).toBe(propio.vtt_key);
        expect((await revisarCurso(tx, 'INC')).accion).toBe('al_dia');
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    await expect(prueba).rejects.toBeInstanceOf(Deshacer);
  }, 150_000);
});
