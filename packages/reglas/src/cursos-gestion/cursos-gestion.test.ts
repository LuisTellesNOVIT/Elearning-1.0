import { describe, expect, it } from 'vitest';
import {
  avanceRecalculado,
  faltantesParaPublicar,
  leerDimensionesImagen,
  leerPaqueteScorm,
  MENSAJE_CODIGO_INVALIDO,
  MENSAJE_TITULO_INVALIDO,
  MENSAJES_LECCION,
  MENSAJES_PORTADA,
  MENSAJES_SCORM,
  mensajePublicacion,
  normalizarRuta,
  normalizarTituloCurso,
  puedeCambiarCodigo,
  nombreAseguradora,
  puedeEliminarCurso,
  puedeRetirarCurso,
  recorte16x9,
  sanearHtml,
  TIPOS_LECCION_EDITOR,
  tomaVersionNueva,
  transicionCurso,
  validarArchivo,
  validarCodigoCurso,
  validarDimensionesPortada,
  validarEnlaceHttps,
  validarTextoLeccion,
} from './index.js';

const MB = 1024 * 1024;

describe('RN-CUR-01 · título del curso', () => {
  it('CP-CUR-03: 4 y 121 caracteres son inválidos; 5 y 120 se aceptan', () => {
    expect(normalizarTituloCurso('a'.repeat(4))).toMatchObject({
      ok: false,
      error: { regla: 'RN-CUR-01', codigo: 'VALIDACION', mensaje: MENSAJE_TITULO_INVALIDO },
    });
    expect(normalizarTituloCurso('a'.repeat(121)).ok).toBe(false);
    expect(normalizarTituloCurso('a'.repeat(5)).ok).toBe(true);
    expect(normalizarTituloCurso('a'.repeat(120)).ok).toBe(true);
    expect(normalizarTituloCurso('  Trabajos   en altura ')).toEqual({
      ok: true,
      valor: 'Trabajos en altura',
    });
  });
});

describe('RN-CUR-08 · código del curso', () => {
  it('CP-CUR-08: «S» y «SEGURID» son inválidos; 2 a 6 A-Z0-9 se aceptan', () => {
    for (const c of ['S', 'SEGURID', 'sst', 'AB-1', 'ÑAN']) {
      expect(validarCodigoCurso(c)).toMatchObject({
        ok: false,
        error: { regla: 'RN-CUR-08', mensaje: MENSAJE_CODIGO_INVALIDO },
      });
    }
    for (const c of ['SST', 'AND1', 'LOTO', 'A1', 'ABCDEF'])
      expect(validarCodigoCurso(c).ok).toBe(true);
  });

  it('CP-CUR-08: el código se cambia solo en borrador que nunca se publicó', () => {
    expect(puedeCambiarCodigo('borrador', false)).toBe(true);
    expect(puedeCambiarCodigo('publicado', true)).toBe(false);
    expect(puedeCambiarCodigo('archivado', true)).toBe(false);
  });
});

describe('Ciclo de vida del curso (P-79, #157)', () => {
  it('publica desde borrador o archivado y archiva solo lo publicado', () => {
    expect(transicionCurso('borrador', 'publicar')).toEqual({ ok: true, valor: 'publicado' });
    expect(transicionCurso('archivado', 'publicar')).toEqual({ ok: true, valor: 'publicado' });
    expect(transicionCurso('publicado', 'archivar')).toEqual({ ok: true, valor: 'archivado' });
  });

  it('toda otra transición es 409 TRANSICION_INVALIDA', () => {
    for (const [estado, accion] of [
      ['publicado', 'publicar'],
      ['borrador', 'archivar'],
      ['archivado', 'archivar'],
    ] as const) {
      expect(transicionCurso(estado, accion)).toMatchObject({
        ok: false,
        error: { codigo: 'TRANSICION_INVALIDA' },
      });
    }
  });

  it('RN-CUR-04: con matrículas activas no se elimina (409)', () => {
    expect(puedeEliminarCurso(2)).toMatchObject({
      ok: false,
      error: {
        regla: 'RN-CUR-04',
        codigo: 'CONFLICTO',
        mensaje: 'El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.',
      },
    });
    expect(puedeEliminarCurso(0).ok).toBe(true);
  });

  it('RN-CUR-04 · CP-CUR-16: el curso base de la aseguradora no se archiva ni se elimina (409)', () => {
    expect(puedeRetirarCurso('FeSeguros S.A.')).toMatchObject({
      ok: false,
      error: {
        regla: 'RN-CUR-04',
        codigo: 'CONFLICTO',
        mensaje: 'Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.',
      },
    });
    expect(puedeRetirarCurso(null).ok).toBe(true);
  });

  it('RN-CUR-04: el nombre de la aseguradora va sin el tipo de sociedad', () => {
    expect(nombreAseguradora('FeSeguros S.A.')).toBe('FeSeguros');
    expect(nombreAseguradora('Seguros del Sur S.A.C.')).toBe('Seguros del Sur');
    expect(nombreAseguradora('Rímac SAA')).toBe('Rímac');
    expect(nombreAseguradora('Protección Total')).toBe('Protección Total');
  });
});

describe('RN-CUR-02 y RN-BAN-07 · requisitos para publicar', () => {
  const completo = {
    portada_url: 'archivo:cursos/x/portada.webp',
    descripcion: 'Curso de trabajos en altura para operarios de planta.',
    lecciones_por_modulo: [3],
    evaluacion: { cantidad_sorteo: 10 },
    preguntas_en_banco: 12,
  };

  it('CP-CUR-01: sin portada ni evaluación responde «Para publicar falta: portada, evaluación final.»', () => {
    const f = faltantesParaPublicar({ ...completo, portada_url: '', evaluacion: null });
    expect(f.map((x) => x.campo)).toEqual(['portada', 'evaluacion']);
    expect(mensajePublicacion(f)).toBe('Para publicar falta: portada, evaluación final.');
  });

  it('lista descripción corta y curso sin lecciones', () => {
    const f = faltantesParaPublicar({
      ...completo,
      descripcion: 'Corta',
      lecciones_por_modulo: [0, 0],
    });
    expect(mensajePublicacion(f)).toBe(
      'Para publicar falta: descripción de al menos 30 caracteres, un módulo con al menos una lección.',
    );
  });

  it('CP-BAN-03: banco con menos preguntas que el sorteo no se publica (RN-BAN-07)', () => {
    const f = faltantesParaPublicar({ ...completo, preguntas_en_banco: 7 });
    expect(f).toEqual([
      {
        campo: 'banco',
        regla: 'RN-BAN-07',
        mensaje: 'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
      },
    ]);
    expect(mensajePublicacion(f)).toBe(
      'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
    );
  });

  it('completo no tiene faltantes', () => {
    expect(faltantesParaPublicar(completo)).toEqual([]);
  });
});

describe('RN-CUR-06 · tamaños y tipos', () => {
  it('CP-CUR-02: un MP4 de 2.5 GB responde 413 «El archivo supera el máximo de 2048 MB.»', () => {
    expect(
      validarArchivo({ tipo: 'video', mime: 'video/mp4', bytes: Math.round(2.5 * 1024 * MB) }),
    ).toMatchObject({
      ok: false,
      error: { codigo: 'ARCHIVO_GRANDE', mensaje: 'El archivo supera el máximo de 2048 MB.' },
    });
    expect(validarArchivo({ tipo: 'video', mime: 'video/mp4', bytes: 2048 * MB }).ok).toBe(true);
  });

  it('CP-CUR-14: un ZIP de 510 MB responde «El archivo supera el máximo de 500 MB.»', () => {
    expect(
      validarArchivo({ tipo: 'scorm', mime: 'application/zip', bytes: 510 * MB }),
    ).toMatchObject({ ok: false, error: { mensaje: 'El archivo supera el máximo de 500 MB.' } });
  });

  it('PDF 50 MB y presentación 100 MB', () => {
    expect(validarArchivo({ tipo: 'pdf', mime: 'application/pdf', bytes: 51 * MB }).ok).toBe(false);
    expect(validarArchivo({ tipo: 'pdf', mime: 'application/pdf', bytes: 50 * MB }).ok).toBe(true);
    expect(
      validarArchivo({
        tipo: 'presentacion',
        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        bytes: 101 * MB,
      }).ok,
    ).toBe(false);
    expect(validarArchivo({ tipo: 'video', mime: 'video/quicktime', bytes: MB }).ok).toBe(false);
  });
});

describe('RN-CUR-03 · portada', () => {
  it('CP-CUR-04: GIF y PNG de 5.1 MB responden 422; las dimensiones se validan aparte', () => {
    expect(validarArchivo({ tipo: 'portada', mime: 'image/gif', bytes: MB })).toMatchObject({
      ok: false,
      error: { codigo: 'VALIDACION', mensaje: MENSAJES_PORTADA.formato },
    });
    expect(
      validarArchivo({ tipo: 'portada', mime: 'image/png', bytes: Math.round(5.1 * MB) }),
    ).toMatchObject({
      ok: false,
      error: { codigo: 'VALIDACION', mensaje: MENSAJES_PORTADA.tamano },
    });
    expect(validarDimensionesPortada({ ancho: 1279, alto: 720 })).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_PORTADA.dimensiones },
    });
  });

  it('CP-CUR-04: un WebP de 1600×1200 se acepta y se recorta a 16:9 (1600×900 centrado)', () => {
    expect(validarDimensionesPortada({ ancho: 1600, alto: 1200 })).toEqual({
      ok: true,
      valor: { x: 0, y: 150, ancho: 1600, alto: 900 },
    });
    expect(recorte16x9({ ancho: 3000, alto: 1000 })).toEqual({
      x: 611,
      y: 0,
      ancho: 1777,
      alto: 1000,
    });
  });

  it('lee las dimensiones de PNG, JPEG y WebP desde la cabecera', () => {
    const png = Buffer.alloc(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.write('IHDR', 12, 'ascii');
    png.writeUInt32BE(1600, 16);
    png.writeUInt32BE(900, 20);
    expect(leerDimensionesImagen(png)).toEqual({ formato: 'png', ancho: 1600, alto: 900 });

    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0,
      0x04, 0xff, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(leerDimensionesImagen(jpeg)).toEqual({ formato: 'jpeg', ancho: 1279, alto: 720 });

    const webp = Buffer.alloc(30);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    webp.write('VP8X', 12, 'ascii');
    webp.writeUIntLE(1599, 24, 3);
    webp.writeUIntLE(1199, 27, 3);
    expect(leerDimensionesImagen(webp)).toEqual({ formato: 'webp', ancho: 1600, alto: 1200 });

    expect(leerDimensionesImagen(Buffer.from('GIF89a......'))).toBeNull();
  });
});

describe('RN-CUR-09 · lecciones', () => {
  it('CP-CUR-09: el texto se guarda sin el script', () => {
    const r = validarTextoLeccion(
      '<p>Use <strong>arnés</strong></p><script>alert("x")</script><p onclick="robar()">Fin</p>',
    );
    expect(r).toEqual({ ok: true, valor: '<p>Use <strong>arnés</strong></p><p>Fin</p>' });
  });

  it('CP-CUR-09: 50,001 caracteres responden 422', () => {
    expect(validarTextoLeccion(`<p>${'a'.repeat(49_993)}</p>`).ok).toBe(true);
    expect(validarTextoLeccion(`<p>${'a'.repeat(49_994)}</p>`)).toMatchObject({
      ok: false,
      error: { regla: 'RN-CUR-09', mensaje: MENSAJES_LECCION.textoLargo },
    });
  });

  it('CP-CUR-09: http:// responde 422 y https:// se guarda', () => {
    expect(validarEnlaceHttps('http://www.gob.pe/sunafil')).toMatchObject({
      ok: false,
      error: { mensaje: 'El enlace debe empezar con https://.' },
    });
    expect(validarEnlaceHttps('https://www.gob.pe/sunafil')).toEqual({
      ok: true,
      valor: 'https://www.gob.pe/sunafil',
    });
    expect(validarEnlaceHttps('javascript:alert(1)').ok).toBe(false);
  });

  it('el saneamiento quita estilos, iframes, svg, comentarios y enlaces que no son https', () => {
    const sucio =
      '<h2 style="color:red">Título</h2><!-- x --><iframe src="https://x"></iframe>' +
      '<a href="javascript:alert(1)">mal</a><a href="https://sunafil.gob.pe" onmouseover="x()">bien</a>' +
      '<svg><script>alert(1)</script></svg><img src=x onerror=alert(1)><ul><li>uno<li>dos</ul>3 < 4 & 5';
    expect(sanearHtml(sucio)).toBe(
      '<h2>Título</h2><a>mal</a><a href="https://sunafil.gob.pe" target="_blank" rel="noopener noreferrer">bien</a>' +
        '<ul><li>uno<li>dos</li></li></ul>3 &lt; 4 &amp; 5',
    );
  });

  it('decisión #18: sesion_vivo no aparece en el selector del editor', () => {
    expect(TIPOS_LECCION_EDITOR).not.toContain('sesion_vivo');
    expect(TIPOS_LECCION_EDITOR).toEqual([
      'video',
      'pdf',
      'presentacion',
      'texto',
      'enlace',
      'scorm',
    ]);
  });
});

describe('RN-CUR-10 · paquete SCORM', () => {
  const manifiesto12 = `<?xml version="1.0"?>
    <manifest identifier="m" xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
      <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>
      <organizations default="org1"><organization identifier="org1"><title>Altura</title>
        <item identifier="i1" identifierref="r1"><title>Inicio</title></item></organization></organizations>
      <resources><resource identifier="r1" type="webcontent" adlcp:scormtype="sco" href="contenido/index.html"/></resources>
    </manifest>`;

  it('CP-CUR-14: un SCORM 1.2 válido queda con su versión y punto de entrada', () => {
    expect(leerPaqueteScorm(['imsmanifest.xml', 'contenido/index.html'], manifiesto12)).toEqual({
      ok: true,
      valor: { version: '1.2', punto_entrada: 'contenido/index.html' },
    });
  });

  it('reconoce SCORM 2004 por schemaversion', () => {
    const m = manifiesto12
      .replace(
        '<schemaversion>1.2</schemaversion>',
        '<schemaversion>2004 4th Edition</schemaversion>',
      )
      .replace('adlcp_rootv1p2', 'adlcp_v1p3');
    expect(leerPaqueteScorm(['contenido/index.html'], m)).toMatchObject({
      ok: true,
      valor: { version: '2004' },
    });
  });

  it('CP-CUR-14: sin manifiesto o xAPI queda con el motivo', () => {
    expect(leerPaqueteScorm(['index.html'], null)).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_SCORM.sinManifiesto },
    });
    expect(leerPaqueteScorm(['tincan.xml', 'index.html'], null)).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_SCORM.xapi },
    });
    expect(leerPaqueteScorm(['otro.html'], manifiesto12)).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_SCORM.puntoEntradaFalta },
    });
  });

  it('normaliza rutas y no deja salir del paquete', () => {
    expect(normalizarRuta('./a/../b/c.html')).toBe('b/c.html');
    expect(normalizarRuta('../secreto')).toBe('');
  });
});

describe('RN-CUR-05 · versión nueva', () => {
  it('CP-CUR-06 y CP-CUR-10: solo no_iniciado y en_curso pasan a la versión nueva', () => {
    expect(['no_iniciado', 'en_curso'].every(tomaVersionNueva)).toBe(true);
    expect(
      ['completado', 'aprobado', 'desaprobado', 'vencido', 'cerrado'].some(tomaVersionNueva),
    ).toBe(false);
  });

  it('CP-CUR-06: 3 de 10 lecciones completadas = 30 %', () => {
    expect(avanceRecalculado(10, 3)).toBe(30);
    expect(avanceRecalculado(7, 3)).toBe(43);
    expect(avanceRecalculado(0, 0)).toBe(0);
  });
});
