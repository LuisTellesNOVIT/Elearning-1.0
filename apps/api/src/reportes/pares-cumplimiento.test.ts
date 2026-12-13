import { cumplimiento } from '@novit/reglas';
import { describe, expect, it } from 'vitest';
import {
  type FilaMatriculaCumplimiento,
  paresDesdeMatriculas,
  usuarioActivoParaCumplimiento,
} from './pares-cumplimiento.js';

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);

let siguiente = 0;
const fila = (
  usuario: string,
  curso: string,
  extra: Partial<FilaMatriculaCumplimiento> = {},
): FilaMatriculaCumplimiento => {
  siguiente += 1;
  return {
    id: `m${siguiente}`,
    empresa_id: 'andina',
    usuario_id: usuario,
    curso_id: curso,
    origen: 'admin',
    estado: 'en_curso',
    nota_minima: 14,
    fecha_limite: null,
    creado_en: new Date(Date.UTC(2025, 0, siguiente)),
    usuario: { estado: 'activo', eliminado_en: null, sede_id: 'lima' },
    curso: { titulo: `Curso ${curso}`, obligatorio: true, alto_riesgo: false },
    certificados: [],
    intentos: [],
    ...extra,
  };
};

const certificado = (
  matricula: string,
  estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado',
  emitido = '2025-12-20',
) => ({
  id: `c-${matricula}`,
  matricula_id: matricula,
  estado,
  emitido_en: dia(emitido),
  vence_en: dia('2026-12-20'),
});

describe('RN-REP-04 · pares trabajador–curso desde las matrículas (HU-A01)', () => {
  it('CP-REP-05: la matrícula de recertificación no duplica a Juan y su estado sale del certificado', () => {
    const anterior = fila('juan', 'SST', { estado: 'aprobado' });
    anterior.certificados = [certificado(anterior.id, 'por_vencer')];
    const recert = fila('juan', 'SST', { origen: 'recertificacion', estado: 'no_iniciado' });
    const norma = fila('norma', 'SST', { estado: 'aprobado' });
    norma.certificados = [certificado(norma.id, 'vigente')];

    const pares = paresDesdeMatriculas([anterior, recert, norma]);
    expect(pares).toHaveLength(2);
    expect(pares.find((p) => p.usuario_id === 'juan')).toMatchObject({
      estado: 'por_vencer',
      obligatorio: true,
    });
    expect(cumplimiento(pares)).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });

    // Vence sin aprobar la recertificación: 1 de 2.
    anterior.certificados = [certificado(anterior.id, 'vencido')];
    expect(cumplimiento(paresDesdeMatriculas([anterior, recert, norma]))).toEqual({
      asignados: 2,
      cumplen: 1,
      porcentaje: 50,
    });
  });

  it('P-97: un certificado revocado se ve «Vencido» y no cumple', () => {
    const m = fila('norma', 'SST', { estado: 'aprobado' });
    m.certificados = [certificado(m.id, 'revocado')];
    const [par] = paresDesdeMatriculas([m]);
    expect(par?.estado).toBe('vencido');
    expect(cumplimiento(paresDesdeMatriculas([m])).cumplen).toBe(0);
  });

  it('#154: obligatorio solo si el curso lo es y la primera matrícula la asignó la empresa', () => {
    const [autoinscrito] = paresDesdeMatriculas([fila('a', 'SST', { origen: 'autoinscripcion' })]);
    expect(autoinscrito?.obligatorio).toBe(false);
    const [noObligatorio] = paresDesdeMatriculas([
      fila('b', 'RCP', { curso: { titulo: 'RCP', obligatorio: false, alto_riesgo: false } }),
    ]);
    expect(noObligatorio?.obligatorio).toBe(false);
    // La de recertificación hereda la decisión de la original (autoinscripción): no es obligatoria.
    const original = fila('c', 'SST', { origen: 'autoinscripcion', estado: 'aprobado' });
    original.certificados = [certificado(original.id, 'por_vencer')];
    const [heredado] = paresDesdeMatriculas([
      original,
      fila('c', 'SST', { origen: 'recertificacion', estado: 'no_iniciado' }),
    ]);
    expect(heredado?.obligatorio).toBe(false);
  });

  it('CP-REP-03: solo matrículas cerradas dejan el par sin estado (fuera del universo)', () => {
    const cerrada = fila('a', 'SST', { estado: 'cerrado' });
    cerrada.certificados = [certificado(cerrada.id, 'vigente')];
    const pares = paresDesdeMatriculas([cerrada]);
    expect(pares[0]?.estado).toBeNull();
    expect(cumplimiento(pares).asignados).toBe(0);
  });

  it('CP-REP-04: la fecha límite viene de la matrícula que cursa; «Desaprobado» con los intentos', () => {
    const enCurso = fila('a', 'SST', { fecha_limite: dia('2026-12-03') });
    expect(paresDesdeMatriculas([enCurso])[0]?.fecha_limite).toEqual(dia('2026-12-03'));
    const completado = fila('b', 'SST', {
      estado: 'completado',
      intentos: [
        {
          estado: 'enviado',
          nota: { toString: () => '11.5' },
          iniciado_en: dia('2026-12-01'),
          enviado_en: dia('2026-12-01'),
        },
      ],
    });
    expect(paresDesdeMatriculas([completado])[0]?.estado).toBe('desaprobado');
  });

  it('P-127 #228 (propuesta): solo un usuario dado de baja sale del universo', () => {
    expect(usuarioActivoParaCumplimiento({ estado: 'activo', eliminado_en: null })).toBe(true);
    expect(usuarioActivoParaCumplimiento({ estado: 'pre_matriculado', eliminado_en: null })).toBe(
      true,
    );
    expect(usuarioActivoParaCumplimiento({ estado: 'bloqueado', eliminado_en: null })).toBe(true);
    expect(usuarioActivoParaCumplimiento({ estado: 'inactivo', eliminado_en: null })).toBe(false);
    expect(usuarioActivoParaCumplimiento({ estado: 'activo', eliminado_en: new Date() })).toBe(
      false,
    );
  });
});
