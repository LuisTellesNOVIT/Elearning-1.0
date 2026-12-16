import { describe, expect, it } from 'vitest';
import {
  debeMostrarse,
  debeOcultarse,
  LIMITES_COMUNIDAD,
  MENSAJES_COMUNIDAD,
  porcentajeLectura,
  puedeAsistir,
  puedePublicarTipo,
  puedeVotar,
  tipoImagen,
  transicionComunidadValida,
  transicionPublicacionValida,
  validarComentario,
  validarImagen,
  validarPublicacion,
} from './publicaciones.js';

// HU-T09 (#87): reglas puras de las publicaciones y comentarios. Reloj fijo en hora de Lima
// (UTC−5): 16/12/2026 10:00 en Lima = 15:00 UTC.
const AHORA = new Date('2026-12-16T15:00:00Z');
const DIA = 86_400_000;

const jpg = (bytes: number) => {
  const b = new Uint8Array(bytes);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const png = (bytes: number) => {
  const b = new Uint8Array(bytes);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
const gif = () => new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]);

describe('RN-COM-01 · Límites de una publicación (CP-COM-05)', () => {
  it('RN-COM-01: sin texto o con 2,001 caracteres responde 422; con 1 y 2,000 pasa', () => {
    for (const texto of ['', '   ', 'a'.repeat(2001)]) {
      const r = validarPublicacion({ tipo: 'practica', texto }, AHORA);
      expect(r.ok, texto.length.toString()).toBe(false);
      if (!r.ok) expect(r.campos[0]?.mensaje).toBe(MENSAJES_COMUNIDAD.textoPublicacion);
    }
    for (const texto of ['a', 'ñ'.repeat(2000)]) {
      expect(validarPublicacion({ tipo: 'practica', texto }, AHORA).ok).toBe(true);
    }
  });

  it('RN-COM-01: la imagen es JPG o PNG por su contenido real, de hasta 5 MB (CP-COM-16)', () => {
    expect(validarImagen(png(LIMITES_COMUNIDAD.imagenBytes))).toEqual({
      ok: true,
      valor: 'image/png',
    });
    expect(validarImagen(jpg(2 * 1024 * 1024))).toEqual({ ok: true, valor: 'image/jpeg' });
    for (const b of [jpg(Math.round(5.1 * 1024 * 1024)), gif(), new Uint8Array()]) {
      const r = validarImagen(b);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toEqual({
          regla: 'RN-COM-01',
          codigo: 'VALIDACION',
          mensaje: 'La imagen debe ser JPG o PNG de hasta 5 MB.',
        });
      }
    }
    expect(tipoImagen(gif())).toBeNull();
  });
});

describe('RN-COM-02 · Quién publica cada tipo (CP-COM-01, CP-COM-09)', () => {
  it('RN-COM-02: anuncios y eventos solo quien modera; preguntas, encuestas y prácticas, cualquiera', () => {
    expect(puedePublicarTipo('anuncio', false)).toBe(false);
    expect(puedePublicarTipo('evento', false)).toBe(false);
    for (const t of ['pregunta', 'encuesta', 'practica'] as const) {
      expect(puedePublicarTipo(t, false)).toBe(true);
    }
    expect(puedePublicarTipo('anuncio', true)).toBe(true);
    expect(puedePublicarTipo('evento', true)).toBe(true);
  });
});

describe('RN-COM-04 · Encuesta rápida (CP-COM-06)', () => {
  const encuesta = (opciones: string[], cierre_dias?: number) =>
    validarPublicacion({ tipo: 'encuesta', texto: '¿Qué EPP usas?', opciones, cierre_dias }, AHORA);

  it('RN-COM-04: 1 o 5 opciones, o una de 61 caracteres, responden 422', () => {
    expect(encuesta(['Casco']).ok).toBe(false);
    expect(encuesta(['A', 'B', 'C', 'D', 'E']).ok).toBe(false);
    const larga = encuesta(['Casco', 'x'.repeat(61)]);
    expect(larga.ok).toBe(false);
    if (!larga.ok) expect(larga.campos[0]?.mensaje).toBe(MENSAJES_COMUNIDAD.opcionLargo);
  });

  it('RN-COM-04: 4 opciones de hasta 60 caracteres cierran a los 7 días por defecto', () => {
    const r = encuesta(['Casco', 'Lentes', 'Guantes', 'x'.repeat(60)]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.valor.cierra_en?.getTime()).toBe(AHORA.getTime() + 7 * DIA);
  });

  it('RN-COM-04: el plazo va de 1 a 30 días; 0 y 31 responden 422', () => {
    expect(encuesta(['A', 'B'], 1).ok).toBe(true);
    expect(encuesta(['A', 'B'], 30).ok).toBe(true);
    for (const dias of [0, 31]) {
      const r = encuesta(['A', 'B'], dias);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.campos[0]?.mensaje).toBe(MENSAJES_COMUNIDAD.cierreDias);
    }
  });

  it('RN-COM-04: se vota y cambia hasta el cierre; después, 409 CONFLICTO', () => {
    const cierre = new Date(AHORA.getTime() + 7 * DIA);
    expect(puedeVotar(cierre, 4, 2, AHORA)).toEqual({ ok: true, valor: 2 });
    const tarde = puedeVotar(cierre, 4, 1, new Date(cierre.getTime()));
    expect(tarde.ok).toBe(false);
    if (!tarde.ok) expect(tarde.error.codigo).toBe('CONFLICTO');
    const fuera = puedeVotar(cierre, 4, 4, AHORA);
    expect(fuera.ok).toBe(false);
    if (!fuera.ok) expect(fuera.error.codigo).toBe('VALIDACION');
  });
});

describe('RN-COM-05 · Evento (CP-COM-03, CP-COM-19)', () => {
  it('RN-COM-05: la fecha debe ser futura; sin cupos es sin límite', () => {
    const ayer = validarPublicacion(
      { tipo: 'evento', texto: 'Simulacro', evento_fecha: new Date(AHORA.getTime() - DIA) },
      AHORA,
    );
    expect(ayer.ok).toBe(false);
    if (!ayer.ok) expect(ayer.campos[0]?.mensaje).toBe('La fecha del evento debe ser futura.');
    const manana = validarPublicacion(
      { tipo: 'evento', texto: 'Simulacro', evento_fecha: new Date(AHORA.getTime() + DIA) },
      AHORA,
    );
    expect(manana.ok).toBe(true);
    if (manana.ok) expect(manana.valor.evento_cupos).toBeNull();
    const cero = validarPublicacion(
      {
        tipo: 'evento',
        texto: 'Simulacro',
        evento_fecha: new Date(AHORA.getTime() + DIA),
        evento_cupos: 0,
      },
      AHORA,
    );
    expect(cero.ok).toBe(false);
  });

  it('RN-COM-05: «No quedan cupos.» al llegar al cupo y «El evento ya pasó.» después de la fecha', () => {
    const fecha = new Date(AHORA.getTime() + DIA);
    expect(puedeAsistir(fecha, AHORA, { evento_cupos: 5, inscritos: 4 })).toBeNull();
    expect(puedeAsistir(fecha, AHORA, { evento_cupos: null, inscritos: 500 })).toBeNull();
    expect(puedeAsistir(fecha, AHORA, { evento_cupos: 5, inscritos: 5 })?.mensaje).toBe(
      'No quedan cupos.',
    );
    expect(puedeAsistir(fecha, new Date(fecha.getTime()), null)).toEqual({
      regla: 'RN-COM-05',
      codigo: 'CONFLICTO',
      mensaje: 'El evento ya pasó.',
    });
  });
});

describe('RN-COM-06 · Porcentaje de lectura (CP-COM-07)', () => {
  it('RN-COM-06: lecturas ÷ miembros sin el autor, redondeado a entero', () => {
    expect(porcentajeLectura(4, 10)).toBe(40);
    expect(porcentajeLectura(1, 3)).toBe(33);
    expect(porcentajeLectura(2, 3)).toBe(67);
    expect(porcentajeLectura(0, 0)).toBe(0);
  });
});

describe('RN-COM-07 · Reportes y máquina de publicacion.estado (CP-COM-04, CP-COM-11)', () => {
  it('RN-COM-07: con 3 reportes abiertos se oculta; descartar lo vuelve a mostrar', () => {
    expect(debeOcultarse('publicada', 2)).toBe(false);
    expect(debeOcultarse('publicada', 3)).toBe(true);
    expect(debeOcultarse('oculta', 4)).toBe(false);
    expect(debeMostrarse('oculta', { abiertos: 0, revisados: 0 })).toBe(true);
    expect(debeMostrarse('oculta', { abiertos: 0, revisados: 1 })).toBe(false);
    expect(debeMostrarse('oculta', { abiertos: 1, revisados: 0 })).toBe(false);
  });

  it('P-142: solo las transiciones de 08; eliminar lo eliminado no se permite', () => {
    expect(transicionPublicacionValida('publicada', 'oculta')).toBe(true);
    expect(transicionPublicacionValida('oculta', 'publicada')).toBe(true);
    expect(transicionPublicacionValida('publicada', 'eliminada')).toBe(true);
    expect(transicionPublicacionValida('oculta', 'eliminada')).toBe(true);
    expect(transicionPublicacionValida('eliminada', 'eliminada')).toBe(false);
    expect(transicionPublicacionValida('eliminada', 'publicada')).toBe(false);
    expect(transicionComunidadValida('activa', 'archivada')).toBe(true);
    expect(transicionComunidadValida('archivada', 'archivada')).toBe(false);
  });
});

describe('RN-COM-08 · Comentarios (CP-COM-08)', () => {
  it('RN-COM-08: 1 a 1,000 caracteres y un solo nivel de respuesta', () => {
    expect(validarComentario('', null)[0]?.mensaje).toBe(MENSAJES_COMUNIDAD.textoComentario);
    expect(validarComentario('x'.repeat(1001), null)).toHaveLength(1);
    expect(validarComentario('x', null)).toEqual([]);
    expect(validarComentario('x'.repeat(1000), { padre_id: null })).toEqual([]);
    expect(validarComentario('Gracias', { padre_id: 'otro' })[0]?.mensaje).toBe(
      MENSAJES_COMUNIDAD.segundoNivel,
    );
  });
});
