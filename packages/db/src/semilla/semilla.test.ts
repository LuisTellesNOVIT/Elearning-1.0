import { describe, expect, it } from 'vitest';
import {
  ASEGURADORA,
  CUENTAS,
  EMPRESA,
  PUESTOS,
  SEDES,
  TRABAJADORES,
  correoDePrueba,
} from './datos-etapa-0.js';
import { avisoSuperadminSemilla, verificarEntornoSemilla } from './semilla.js';

// Datos semilla de la etapa 0 (#54): conformidad con el Excel de ejemplo, las reglas y los casos CP.
// La carga real contra PostgreSQL está en semilla.integracion.test.ts.

/** RN-ORG-01: 11 dígitos, empieza con 10 o 20 y dígito verificador módulo 11 de SUNAT. */
function rucValido(ruc: string): boolean {
  if (!/^(10|20)\d{9}$/.test(ruc)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((total, peso, i) => total + peso * Number(ruc[i]), 0);
  const digito = (11 - (suma % 11)) % 10;
  return digito === Number(ruc[10]);
}

const personas = [...TRABAJADORES, ...CUENTAS];
const documentos = personas.map((p) => p.nro_documento);
const correos = [
  ...TRABAJADORES.map((t) => correoDePrueba(t.nombres, t.apellido_paterno)),
  ...CUENTAS.map((c) => c.email),
];

describe('Semilla de la etapa 0: organización (#54)', () => {
  it('FeSeguros y Empresa Andina con RUC válidos y distintos (RN-ORG-01, decisión #13)', () => {
    expect(rucValido(ASEGURADORA.ruc)).toBe(true);
    expect(rucValido(EMPRESA.ruc)).toBe(true);
    expect(EMPRESA.ruc).toBe('20512345671');
    // CP-EMI-06 necesita un RUC válido que no esté registrado.
    expect([ASEGURADORA.ruc, EMPRESA.ruc]).not.toContain('20999999990');
  });

  it('la empresa tiene la póliza de CP-ACT-01 y el color de marca de la aseguradora', () => {
    expect(EMPRESA.nro_poliza_sctr).toBe('SCTR-2026-004512');
    expect(ASEGURADORA.color_primario).toMatch(/^#[0-9A-F]{6}$/);
    expect(ASEGURADORA.nombre_portal).toBe('Escuela de Prevención');
  });

  it('4 sedes del Excel, con Planta Lima (CP-SEG-10)', () => {
    expect(SEDES.map((s) => s.nombre)).toEqual([
      'Administración',
      'Planta Lima',
      'Sede Arequipa',
      'Unidad Minera Sur',
    ]);
  });

  it('RN-ORG-04: nombres de sede y puesto de 2 a 80 caracteres y sin repetir (sin mayúsculas ni tildes)', () => {
    for (const lista of [SEDES.map((s) => s.nombre), PUESTOS.map((p) => p.nombre)]) {
      const normalizados = lista.map((n) =>
        n
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase(),
      );
      expect(new Set(normalizados).size).toBe(lista.length);
      for (const nombre of lista) expect(nombre.length).toBeGreaterThanOrEqual(2);
      for (const nombre of lista) expect(nombre.length).toBeLessThanOrEqual(80);
    }
  });

  it('14 puestos; Supervisor SST es supervisión y Soldador operativo (CP-USR-01, decisión #38)', () => {
    expect(PUESTOS).toHaveLength(14);
    expect(PUESTOS.find((p) => p.nombre === 'Supervisor SST')?.nivel).toBe('supervision');
    expect(PUESTOS.find((p) => p.nombre === 'Soldador')?.nivel).toBe('operativo');
  });

  it('cada trabajador y cuenta usa una sede y un puesto definidos', () => {
    const sedes = new Set(SEDES.map((s) => s.nombre));
    const puestos = new Set(PUESTOS.map((p) => p.nombre));
    for (const t of TRABAJADORES) {
      expect(sedes.has(t.sede), t.sede).toBe(true);
      expect(puestos.has(t.puesto), t.puesto).toBe(true);
    }
    for (const c of CUENTAS) {
      if (c.sede !== undefined) expect(sedes.has(c.sede)).toBe(true);
      if (c.puesto !== undefined) expect(puestos.has(c.puesto)).toBe(true);
      for (const s of c.sedes_supervisadas ?? []) expect(sedes.has(s), s).toBe(true);
    }
  });
});

describe('Semilla de la etapa 0: usuarios (#54)', () => {
  it('48 trabajadores repartidos en las 4 sedes como en el Excel de calificaciones', () => {
    expect(TRABAJADORES).toHaveLength(48);
    const porSede = Object.fromEntries(
      SEDES.map((s) => [s.nombre, TRABAJADORES.filter((t) => t.sede === s.nombre).length]),
    );
    expect(porSede).toEqual({
      Administración: 8,
      'Planta Lima': 16,
      'Sede Arequipa': 10,
      'Unidad Minera Sur': 14,
    });
  });

  it('RN-USR-01: DNI de 8 dígitos y sin repetir', () => {
    for (const dni of documentos) expect(dni).toMatch(/^\d{8}$/);
    expect(new Set(documentos).size).toBe(documentos.length);
  });

  it('RN-USR-02: nombres y apellidos de 2 a 80 letras, espacios, apóstrofe o guion', () => {
    const patron = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,80}$/;
    for (const p of personas) {
      expect(p.nombres).toMatch(patron);
      expect(p.apellido_paterno).toMatch(patron);
      if (p.apellido_materno !== undefined) expect(p.apellido_materno).toMatch(patron);
    }
  });

  it('RN-USR-03: correos en minúscula, sin repetir y en dominios reservados .test', () => {
    for (const correo of correos) {
      expect(correo).toBe(correo.toLowerCase());
      expect(correo).toMatch(/^[a-z0-9.]+@[a-z0-9.-]+\.test$/);
    }
    expect(new Set(correos).size).toBe(correos.length);
    expect(correoDePrueba('Beatriz', 'Ñahui')).toBe('beatriz.nahui@andina.test');
    expect(correoDePrueba('Óscar', 'Benites')).toBe('oscar.benites@andina.test');
  });

  it('CP-SEG-01 y CP-USR-03: existe Norma Quispe Huamán con DNI 45392423', () => {
    expect(TRABAJADORES.find((t) => t.nro_documento === '45392423')).toMatchObject({
      nombres: 'Norma',
      apellido_paterno: 'Quispe',
      apellido_materno: 'Huamán',
      sede: 'Unidad Minera Sur',
      puesto: 'Supervisor SST',
    });
  });

  it('CP-CAL-03: existe el DNI 47706962', () => {
    expect(documentos).toContain('47706962');
  });

  it('CP-ACT-01, CP-ACT-10 y CP-ACT-13: los DNI que deben llegar después o no existir no están', () => {
    // 45781236 llega desde Emifast en la etapa 3; 70123456 y 11111111 no están en la planilla.
    for (const dni of ['45781236', '70123456', '11111111']) expect(documentos).not.toContain(dni);
  });

  it('CP-SEG-05, CP-SEG-10, CP-ACT-38: admin de empresa (María Fuentes), supervisora de Planta Lima y supervisor de dos sedes', () => {
    expect(CUENTAS.find((c) => c.rol === 'admin_empresa')).toMatchObject({
      nombres: 'María',
      apellido_paterno: 'Fuentes',
      email: 'maria.fuentes@andina.test',
    });
    expect(CUENTAS.find((c) => c.rol === 'supervisor')?.sede).toBe('Planta Lima');
    expect(CUENTAS.map((c) => c.rol).sort()).toEqual([
      'admin_aseguradora',
      'admin_empresa',
      'superadmin',
      'supervisor',
      'supervisor',
    ]);
    // P-154 (#316): Jorge Salazar supervisa dos sedes y elige la de la charla.
    expect(CUENTAS.find((c) => c.nro_documento === '40334455')).toMatchObject({
      rol: 'supervisor',
      sedes_supervisadas: ['Planta Lima', 'Unidad Minera Sur'],
    });
  });
});

describe('La semilla no se carga en producción (#54)', () => {
  it('se permite con APP_ENTORNO local o pruebas', () => {
    expect(() => {
      verificarEntornoSemilla({ APP_ENTORNO: 'local' });
    }).not.toThrow();
    expect(() => {
      verificarEntornoSemilla({ APP_ENTORNO: 'pruebas' });
    }).not.toThrow();
  });

  it.each([{ APP_ENTORNO: 'produccion' }, { APP_ENTORNO: '' }, {}, { APP_ENTORNO: 'Produccion' }])(
    'se rechaza con %o',
    (entorno) => {
      expect(() => {
        verificarEntornoSemilla(entorno);
      }).toThrow(/APP_ENTORNO=local o APP_ENTORNO=pruebas/);
    },
  );

  it('se rechaza en el despliegue de producción de Vercel aunque APP_ENTORNO diga pruebas', () => {
    expect(() => {
      verificarEntornoSemilla({ APP_ENTORNO: 'pruebas', VERCEL_ENV: 'production' });
    }).toThrow(/producción de Vercel/);
  });
});

describe('B4 (#143): riesgo del superadmin de la semilla', () => {
  it('el superadmin de la semilla no trae app autenticadora: la carga avisa quién es y qué hacer', () => {
    const superadmin = CUENTAS.find((c) => c.rol === 'superadmin');
    expect(superadmin).toBeDefined();
    expect(superadmin).not.toHaveProperty('totp_secreto');
    const aviso = avisoSuperadminSemilla();
    expect(aviso).toContain(superadmin?.nro_documento);
    expect(aviso).toContain(superadmin?.email);
    expect(aviso).toMatch(/sin app autenticadora/);
    expect(aviso).toMatch(/registra la app, o cambia esa clave/);
  });

  it('sigue negándose fuera de local y pruebas, que es lo que acota el riesgo', () => {
    for (const entorno of [
      { APP_ENTORNO: 'produccion' },
      { APP_ENTORNO: 'pruebas', VERCEL_ENV: 'production' },
    ]) {
      expect(() => {
        verificarEntornoSemilla(entorno);
      }).toThrow();
    }
  });
});
