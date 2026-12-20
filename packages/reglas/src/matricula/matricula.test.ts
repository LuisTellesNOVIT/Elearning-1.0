import { describe, expect, it } from 'vitest';
import {
  avanceDeLecciones,
  avanceDeUsuario,
  avanceEntero,
  coincideBusqueda,
  esMatriculaAbierta,
  esObligatorioPara,
  estadoVisible,
  ETIQUETA_ESTADO_VISIBLE,
  type IntentoResumen,
  MENSAJES_MATRICULA,
  MENSAJES_MATRICULA_EMPRESA,
  mensajePrerrequisito,
  normalizarBusqueda,
  validarAutoinscripcion,
  validarCursoParaMatricular,
  validarMatriculaPorEmpresa,
  validarNuevaMatricula,
} from './matricula.js';

const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000);
const intento = (
  estado: IntentoResumen['estado'],
  nota: number | null,
  enviadoHaceHoras: number,
): IntentoResumen => ({
  estado,
  nota,
  iniciado_en: hace(enviadoHaceHoras + 0.5),
  enviado_en: estado === 'en_curso' ? null : hace(enviadoHaceHoras),
});

describe('RN-PRO-03 · avance entero', () => {
  it('redondea el porcentaje guardado a entero entre 0 y 100', () => {
    expect(avanceEntero(42.86)).toBe(43);
    expect(avanceEntero(42.49)).toBe(42);
    expect(avanceEntero(0)).toBe(0);
    expect(avanceEntero(100)).toBe(100);
    expect(avanceEntero(130)).toBe(100);
    expect(avanceEntero(-3)).toBe(0);
    expect(avanceEntero(Number.NaN)).toBe(0);
  });

  it('CP-PRO-16: 3 de 7 lecciones completadas son 43 %', () => {
    expect(avanceDeLecciones(3, 7)).toBe(43);
    expect(avanceDeLecciones(7, 7)).toBe(100);
    expect(avanceDeLecciones(0, 0)).toBe(0);
  });
});

describe('RN-PRO-01 · matrícula abierta', () => {
  it('no_iniciado, en_curso, completado y desaprobado son abiertas; aprobado, vencido y cerrado no', () => {
    expect(
      ['no_iniciado', 'en_curso', 'completado', 'desaprobado'].every((e) =>
        esMatriculaAbierta(e as never),
      ),
    ).toBe(true);
    expect(['aprobado', 'vencido', 'cerrado'].some((e) => esMatriculaAbierta(e as never))).toBe(
      false,
    );
  });
});

describe('#154 · obligatorio para el trabajador', () => {
  it('es obligatorio si el curso lo es y lo asignó la empresa', () => {
    expect(esObligatorioPara(true, 'admin')).toBe(true);
    expect(esObligatorioPara(true, 'ruta')).toBe(true);
    expect(esObligatorioPara(true, 'emifast')).toBe(true);
    expect(esObligatorioPara(true, 'recertificacion')).toBe(true);
    expect(esObligatorioPara(true, 'autoinscripcion')).toBe(false);
    expect(esObligatorioPara(false, 'admin')).toBe(false);
  });
});

describe('RN-CER-07 · estado visible (decisión #29)', () => {
  const m = (estado: Parameters<typeof estadoVisible>[0]['estado']) => ({
    estado,
    nota_minima: 14,
  });

  it('CP-PRO-16: cada estado de la matrícula con su etiqueta', () => {
    expect(estadoVisible(m('no_iniciado'))?.estado).toBe('no_iniciado');
    expect(estadoVisible(m('en_curso'))?.estado).toBe('en_curso');
    expect(estadoVisible(m('aprobado'))?.estado).toBe('aprobado');
    expect(estadoVisible(m('vencido'))?.estado).toBe('vencido');
    expect(estadoVisible(m('desaprobado'))).toEqual({
      estado: 'desaprobado',
      puede_rendir_desde: null,
    });
    expect(ETIQUETA_ESTADO_VISIBLE.en_curso).toBe('En curso');
    expect(ETIQUETA_ESTADO_VISIBLE.no_iniciado).toBe('No iniciado');
  });

  it('CP-PRO-16: cerrado no se muestra (decisión #10)', () => {
    expect(estadoVisible(m('cerrado'))).toBeNull();
  });

  it('CP-PRO-16: completado sin intentos se ve «En curso»', () => {
    expect(estadoVisible(m('completado'), [])?.estado).toBe('en_curso');
    // Un intento en curso no está calificado.
    expect(estadoVisible(m('completado'), [intento('en_curso', null, 0)])?.estado).toBe('en_curso');
  });

  it('CP-PRO-16: completado con un intento de 12.0 hace 2 horas se ve «Desaprobado» y puede volver a rendir a las 24 horas', () => {
    const intentos = [intento('enviado', 12, 2)];
    const r = estadoVisible(m('completado'), intentos, 24);
    expect(r?.estado).toBe('desaprobado');
    const esperado = (intentos[0]?.enviado_en?.getTime() ?? 0) + 24 * 3_600_000;
    expect(r?.puede_rendir_desde?.getTime()).toBe(esperado);
  });

  it('usa la mejor nota: si alguna alcanza la mínima no es «Desaprobado»', () => {
    const r = estadoVisible(m('completado'), [
      intento('enviado', 12, 30),
      intento('enviado', 15, 2),
    ]);
    expect(r?.estado).toBe('en_curso');
  });

  it('RN-EVA-05: los anulados no cuentan y después de uno anulado no hay espera', () => {
    expect(estadoVisible(m('completado'), [intento('anulado', 5, 1)])?.estado).toBe('en_curso');
    const r = estadoVisible(m('completado'), [
      intento('enviado', 10, 5),
      intento('anulado', null, 1),
    ]);
    expect(r).toEqual({ estado: 'desaprobado', puede_rendir_desde: null });
  });

  it('el intento expirado con nota cuenta como calificado', () => {
    expect(estadoVisible(m('completado'), [intento('expirado', 8, 3)])?.estado).toBe('desaprobado');
  });
});

describe('Búsqueda del catálogo (supuesto 2 de #163)', () => {
  it('ignora mayúsculas, tildes y espacios repetidos', () => {
    expect(normalizarBusqueda('  Prevención   y CONTROL ')).toBe('prevencion y control');
    expect(coincideBusqueda('ALTURA', 'Trabajos en altura', 'ALT')).toBe(true);
    expect(coincideBusqueda('prevencion', 'Prevención y control de incendios', 'INC')).toBe(true);
    expect(coincideBusqueda('loto', 'Riesgo eléctrico y bloqueo LOTO', 'LOTO')).toBe(true);
    expect(coincideBusqueda('rcp', 'Uso correcto de EPP', 'EPP')).toBe(false);
    expect(coincideBusqueda('   ', 'Cualquier curso')).toBe(true);
  });
});

describe('RN-PRO-10, RN-PRO-01, RN-RUT-03 y RN-CUR-04 · autoinscripción', () => {
  const libre = { estado: 'publicado' as const, obligatorio: false };

  it('CP-PRO-11: se inscribe en un curso publicado no obligatorio sin matrículas', () => {
    expect(validarAutoinscripcion(libre, [])).toEqual({ ok: true, valor: true });
  });

  it('CP-PRO-07: con una matrícula abierta responde 409 RN-PRO-01', () => {
    for (const estado of ['no_iniciado', 'en_curso', 'completado', 'desaprobado'] as const) {
      const r = validarAutoinscripcion(libre, [{ estado }]);
      expect(r).toEqual({
        ok: false,
        error: {
          regla: 'RN-PRO-01',
          codigo: 'CONFLICTO',
          mensaje: MENSAJES_MATRICULA.yaMatriculado,
        },
      });
    }
  });

  it('CP-PRO-07: la matrícula cerrada convive con una nueva', () => {
    expect(validarAutoinscripcion(libre, [{ estado: 'cerrado' }]).ok).toBe(true);
    expect(validarAutoinscripcion(libre, [{ estado: 'vencido' }]).ok).toBe(true);
  });

  it('RN-RUT-03: con el curso aprobado y vigente no se crea otra, salvo recertificación', () => {
    const r = validarAutoinscripcion(libre, [{ estado: 'aprobado' }]);
    expect(!r.ok && r.error.regla).toBe('RN-RUT-03');
    expect(validarNuevaMatricula(libre, [{ estado: 'aprobado' }], 'recertificacion').ok).toBe(true);
  });

  it('RN-CUR-04: un curso archivado no admite matrículas nuevas', () => {
    const r = validarAutoinscripcion({ estado: 'archivado', obligatorio: false }, []);
    expect(r).toEqual({
      ok: false,
      error: { regla: 'RN-CUR-04', codigo: 'CONFLICTO', mensaje: MENSAJES_MATRICULA.archivado },
    });
  });

  it('RN-PRO-10 (#154): un curso obligatorio no admite autoinscripción', () => {
    const r = validarAutoinscripcion({ estado: 'publicado', obligatorio: true }, []);
    expect(!r.ok && r.error.regla).toBe('RN-PRO-10');
    // La empresa sí puede matricular en él.
    expect(validarNuevaMatricula({ estado: 'publicado', obligatorio: true }, [], 'admin').ok).toBe(
      true,
    );
  });

  it('RN-RUT-04: el texto del candado', () => {
    expect(mensajePrerrequisito('Seguridad y Salud en el Trabajo (SST)')).toBe(
      'Primero aprueba Seguridad y Salud en el Trabajo (SST).',
    );
  });
});

describe('T-26 (#233) · matrícula por la empresa (P-82 #160)', () => {
  const publicado = { estado: 'publicado' as const, obligatorio: true };
  const activo = { estado: 'activo' as const, es_trabajador: true };

  it('RN-PRO-01: matricula en un curso obligatorio publicado a un trabajador sin matrículas', () => {
    expect(validarMatriculaPorEmpresa(publicado, activo, [])).toEqual({ ok: true, valor: true });
    // Pre-matriculados e invitados también: llegan de Emifast o aún no activan su cuenta.
    for (const estado of ['pre_matriculado', 'invitado', 'bloqueado'] as const) {
      expect(validarMatriculaPorEmpresa(publicado, { ...activo, estado }, []).ok).toBe(true);
    }
  });

  it('CP-PRO-07 y CP-PRO-12: con una matrícula abierta se omite por RN-PRO-01; la cerrada convive', () => {
    for (const estado of ['no_iniciado', 'en_curso', 'completado', 'desaprobado'] as const) {
      expect(validarMatriculaPorEmpresa(publicado, activo, [{ estado }])).toEqual({
        ok: false,
        error: {
          regla: 'RN-PRO-01',
          codigo: 'CONFLICTO',
          mensaje: MENSAJES_MATRICULA_EMPRESA.yaMatriculado,
        },
      });
    }
    expect(validarMatriculaPorEmpresa(publicado, activo, [{ estado: 'cerrado' }]).ok).toBe(true);
    expect(validarMatriculaPorEmpresa(publicado, activo, [{ estado: 'vencido' }]).ok).toBe(true);
  });

  it('CP-PRO-12: aprobado y vigente se omite por RN-RUT-03', () => {
    const r = validarMatriculaPorEmpresa(publicado, activo, [{ estado: 'aprobado' }]);
    expect(r).toEqual({
      ok: false,
      error: {
        regla: 'RN-RUT-03',
        codigo: 'CONFLICTO',
        mensaje: MENSAJES_MATRICULA_EMPRESA.yaAprobado,
      },
    });
  });

  it('CP-CER-17 / RN-CER-06: con el certificado revocado se puede matricular otra vez', () => {
    expect(
      validarMatriculaPorEmpresa(publicado, activo, [
        { estado: 'aprobado', certificado_revocado: true },
      ]),
    ).toEqual({ ok: true, valor: true });
    expect(
      validarMatriculaPorEmpresa(publicado, activo, [
        { estado: 'aprobado', certificado_revocado: false },
      ]).ok,
    ).toBe(false);
  });

  it('RN-USR-06: un trabajador dado de baja no se matricula', () => {
    const r = validarMatriculaPorEmpresa(publicado, { ...activo, estado: 'inactivo' }, []);
    expect(!r.ok && [r.error.regla, r.error.mensaje]).toEqual(['RN-USR-06', 'Está dado de baja.']);
  });

  it('sin el rol trabajador no se matricula', () => {
    const r = validarMatriculaPorEmpresa(publicado, { ...activo, es_trabajador: false }, []);
    expect(!r.ok && r.error.mensaje).toBe('No tiene el rol de trabajador.');
  });

  it('RN-CUR-04: solo un curso publicado admite matrículas de la empresa', () => {
    expect(validarCursoParaMatricular({ estado: 'publicado' }).ok).toBe(true);
    const archivado = validarCursoParaMatricular({ estado: 'archivado' });
    expect(!archivado.ok && archivado.error.mensaje).toBe(MENSAJES_MATRICULA.archivado);
    const borrador = validarCursoParaMatricular({ estado: 'borrador' });
    expect(!borrador.ok && borrador.error.mensaje).toBe('Publica el curso antes de matricular.');
  });
});

describe('avanceDeUsuario (P-178 #433, punto 5; T-81 #436)', () => {
  it('CP-USR-26: promedio entero del avance de sus cursos; sin cursos, null («—»)', () => {
    expect(avanceDeUsuario([100, 43])).toBe(72);
    expect(avanceDeUsuario([0, 0, 0])).toBe(0);
    expect(avanceDeUsuario([])).toBeNull();
  });
});
