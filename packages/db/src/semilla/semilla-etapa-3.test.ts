import { describe, expect, it } from 'vitest';
import { CUENTAS, PUESTOS, TRABAJADORES } from './datos-etapa-0.js';
import { PLANTILLAS } from './datos-etapa-2.js';
import {
  ACTIVADOS_O_EN_CHARLA,
  CATEGORIAS_ENCUESTA,
  DOCUMENTOS_FUERA_DE_PLANILLA,
  ENLACE,
  ENVIOS_ENCUESTA,
  PIN_PRUEBAS,
  PLANILLA_TOTAL,
  PLANTILLAS_ETAPA_3,
  PORCENTAJE_ACTIVACION,
  RESPUESTAS_ENCUESTA,
  SOLICITUDES,
  TRABAJADORES_NUEVOS,
  VALORES_NPS,
} from './datos-etapa-3.js';
import { enviosDeLaEncuesta, tokenHashSemilla, trabajadoresEnPlanilla } from './semilla-etapa-3.js';

// Datos de la semilla de la etapa 3 (#223), sin base de datos.

describe('Semilla de la etapa 3 · planilla y activación (#223)', () => {
  it('CP-ACT-14: 40 en planilla con 31 activados o en charla (78 %)', () => {
    const deEtapa0 = trabajadoresEnPlanilla();
    expect(deEtapa0).toHaveLength(27);
    expect(deEtapa0.length + TRABAJADORES_NUEVOS.length).toBe(PLANILLA_TOTAL);
    const activadosNuevos = TRABAJADORES_NUEVOS.filter((t) => t.situacion !== 'pre_matriculado');
    expect(deEtapa0.length + activadosNuevos.length).toBe(ACTIVADOS_O_EN_CHARLA);
    expect(Math.round((ACTIVADOS_O_EN_CHARLA / PLANILLA_TOTAL) * 100)).toBe(PORCENTAJE_ACTIVACION);
    // Queda gente sin activar para registrar uno más en una charla (32 de 40, 80 %).
    expect(TRABAJADORES_NUEVOS.filter((t) => t.situacion === 'pre_matriculado').length).toBe(9);
  });

  it('decisión #34: la planilla es de trabajadores operativos (nunca el nivel supervisión)', () => {
    const nivel = new Map(PUESTOS.map((p) => [p.nombre, p.nivel]));
    const deEtapa0 = new Set(trabajadoresEnPlanilla());
    for (const t of TRABAJADORES.filter((x) => deEtapa0.has(x.nro_documento))) {
      expect(nivel.get(t.puesto), t.nro_documento).toBe('operativo');
    }
    for (const t of TRABAJADORES_NUEVOS)
      expect(nivel.get(t.puesto), t.nro_documento).toBe('operativo');
  });

  it('CP-ACT-01, CP-ACT-09, CP-ACT-10 y CP-ACT-13: Juan pre_matriculado, Rosa Díaz en planilla y 70123456 fuera', () => {
    const juan = TRABAJADORES_NUEVOS.find((t) => t.nro_documento === '45781236');
    expect(juan).toMatchObject({
      nombres: 'Juan Alberto',
      apellido_paterno: 'Quispe',
      apellido_materno: 'Mamani',
      situacion: 'pre_matriculado',
    });
    expect(trabajadoresEnPlanilla()).toContain('49242600');
    const todos = [
      ...TRABAJADORES.map((t) => t.nro_documento),
      ...CUENTAS.map((c) => c.nro_documento),
      ...TRABAJADORES_NUEVOS.map((t) => t.nro_documento),
      ...SOLICITUDES.map((s) => s.nro_documento),
    ];
    for (const dni of DOCUMENTOS_FUERA_DE_PLANILLA) expect(todos).not.toContain(dni);
    expect(new Set(todos).size).toBe(todos.length);
    for (const dni of todos) expect(dni).toMatch(/^\d{8}$/);
  });

  it('CP-ACT-06: dos cuentas activadas con cuadrilla.andina@example.com', () => {
    expect(TRABAJADORES_NUEVOS.filter((t) => t.situacion === 'activado')).toHaveLength(2);
  });

  it('RN-ACT-07: el PIN de prueba no es trivial ni contiene 4 dígitos seguidos de su documento', () => {
    expect(PIN_PRUEBAS).toMatch(/^\d{6}$/);
    expect(new Set(PIN_PRUEBAS).size).toBeGreaterThan(1);
    expect('0123456789 9876543210').not.toContain(PIN_PRUEBAS);
    for (const t of TRABAJADORES_NUEVOS.filter((x) => x.situacion === 'activado')) {
      for (let i = 0; i + 4 <= t.nro_documento.length; i++) {
        expect(PIN_PRUEBAS).not.toContain(t.nro_documento.slice(i, i + 4));
      }
    }
  });

  it('RN-ACT-02: el código del enlace cumple el formato', () => {
    expect(ENLACE.codigo).toMatch(/^[A-Z0-9-]{3,20}$/);
    expect(ENLACE.url).toBe(`https://escuela.fesegurosperu.com/a/${ENLACE.codigo}`);
  });

  it('RN-ACT-09 a RN-ACT-11: una solicitud pendiente y una aprobada, con correos en minúscula', () => {
    expect(SOLICITUDES.map((s) => s.estado).sort()).toEqual(['aprobada', 'pendiente']);
    for (const s of SOLICITUDES) expect(s.correo).toBe(s.correo.toLowerCase());
  });
});

describe('Semilla de la etapa 3 · encuesta (#223, P-115 #214)', () => {
  it('RN-ENC-01: 5 categorías, 4 preguntas con estrellas y una NPS; textos de 10 a 200 caracteres', () => {
    expect(CATEGORIAS_ENCUESTA.map((c) => c.nombre)).toEqual([
      'Contenido',
      'Instructor',
      'Plataforma',
      'Aplicación en el trabajo',
      'Satisfacción general',
    ]);
    expect(CATEGORIAS_ENCUESTA.map((c) => c.tipo)).toEqual([
      'estrellas',
      'estrellas',
      'estrellas',
      'estrellas',
      'nps',
    ]);
    for (const c of CATEGORIAS_ENCUESTA) {
      expect(c.pregunta.length).toBeGreaterThanOrEqual(10);
      expect(c.pregunta.length).toBeLessThanOrEqual(200);
    }
  });

  it('RN-ENC-05: 34 envíos de trabajadores de la semilla, uno por trabajador y curso, con su hash', () => {
    const envios = enviosDeLaEncuesta();
    expect(envios).toHaveLength(ENVIOS_ENCUESTA);
    expect(new Set(envios.map((e) => `${e.dni}|${e.curso}`)).size).toBe(ENVIOS_ENCUESTA);
    const dnis = new Set(TRABAJADORES.map((t) => t.nro_documento));
    for (const e of envios) expect(dnis.has(e.dni)).toBe(true);
    expect(envios.filter((e) => e.respuesta !== null)).toHaveLength(RESPUESTAS_ENCUESTA);
    expect(tokenHashSemilla('45392423', 'SST')).toMatch(/^[0-9a-f]{64}$/);
    expect(enviosDeLaEncuesta()).toEqual(envios);
  });

  it('RN-ENC-10: los valores NPS de las 25 respuestas dan NPS 72 (19 promotores y 1 detractor)', () => {
    expect(VALORES_NPS).toHaveLength(RESPUESTAS_ENCUESTA);
    const promotores = VALORES_NPS.filter((v) => v >= 9).length;
    const detractores = VALORES_NPS.filter((v) => v <= 6).length;
    expect([promotores, detractores]).toEqual([19, 1]);
    expect(Math.round(((promotores - detractores) / VALORES_NPS.length) * 100)).toBe(72);
  });
});

describe('Semilla de la etapa 3 · plantillas (#223)', () => {
  it('P-113 (#212): una plantilla por clave y canal, sin chocar con las de la etapa 2', () => {
    const claves = [...PLANTILLAS, ...PLANTILLAS_ETAPA_3].map((p) => `${p.clave}|${p.canal}`);
    expect(new Set(claves).size).toBe(claves.length);
    for (const p of PLANTILLAS_ETAPA_3) {
      expect(p.clave).toMatch(/^[a-z0-9_]{1,50}$/);
      if (p.canal === 'whatsapp') {
        // #31: inactivas hasta la aprobación de Meta, y con su variante de correo.
        expect(p.activa).toBe(false);
        expect(PLANTILLAS_ETAPA_3.some((c) => c.clave === p.clave && c.canal === 'correo')).toBe(
          true,
        );
      } else {
        expect(p.asunto).not.toBeNull();
      }
    }
  });

  it('CP-ACT-16 (RN-ACT-06): los avisos de la activación no tienen variante de WhatsApp', () => {
    const activacion = PLANTILLAS_ETAPA_3.filter((p) =>
      /^(activacion_|solicitud_|pin_)/.test(p.clave),
    );
    expect(activacion.length).toBeGreaterThan(0);
    expect(activacion.filter((p) => p.canal === 'whatsapp')).toEqual([]);
  });

  it('P-112 (#211): una plantilla por evento de automatización, en correo y WhatsApp', () => {
    for (const evento of [
      'matricula_creada',
      'curso_por_vencer',
      'certificado_por_vencer',
      'inactividad',
      'curso_desaprobado',
    ]) {
      const canales = PLANTILLAS_ETAPA_3.filter((p) => p.clave === `automatizacion_${evento}`)
        .map((p) => p.canal)
        .sort();
      expect(canales, evento).toEqual(['correo', 'whatsapp']);
    }
  });
});
