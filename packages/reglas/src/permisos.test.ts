import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  alcanceParaPermiso,
  alcanceParaRoles,
  ALCANCES,
  esClavePermiso,
  MATRIZ_PERMISOS,
  type RolAsignado,
  ROLES,
  sedesParaPermiso,
} from './permisos.js';

const SEDE_LIMA = '7d1c9a52-3b4e-4f6a-8b7c-1d2e3f4a5b6c';
const SEDE_CALLAO = '8e2dab63-4c5f-4a7b-9c8d-2e3f4a5b6c7d';

const rol = (
  clave: RolAsignado['clave'],
  extra: Partial<Omit<RolAsignado, 'clave'>> = {},
): RolAsignado => ({ clave, sede_id: null, aprueba_activacion: false, ...extra });

/** Matriz de 05-enums-y-catalogos.md, sección 4: clave → alcance por rol («—» = sin permiso). */
function matrizDelDocumento(): Map<string, (string | null)[]> {
  const texto = readFileSync(
    resolve(
      import.meta.dirname,
      '../../../docs/especificacion/especificacion/05-enums-y-catalogos.md',
    ),
    'utf8',
  );
  const seccion = texto.slice(texto.indexOf('## 4. Permisos por rol'));
  const matriz = new Map<string, (string | null)[]>();
  for (const linea of seccion.split('\n').filter((l) => l.startsWith('| `'))) {
    const [clave = '', ...alcances] = linea
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    // «sede, solo si el admin lo habilita» y «aseguradora (solo promedios…)»: vale la primera palabra.
    matriz.set(
      clave.replaceAll('`', ''),
      alcances
        .slice(0, 5)
        .map((a) =>
          a === '—' ? null : a === ALCANCE_MODERADOR ? 'propio' : (/^[a-z]+/.exec(a)?.[0] ?? a),
        ),
    );
  }
  return matriz;
}

/**
 * Decisión #113 (HU-T09 #87): «comunidades que modera» es el alcance «propio» del trabajador; la API
 * lo limita a las comunidades donde es moderador.
 */
const ALCANCE_MODERADOR = 'comunidades que modera';

/** Alcances del documento que el código aún no implementa. Lista mínima: hoy, ninguno. */
const PENDIENTES: Record<string, (typeof ROLES)[number][]> = {};

describe('Matriz de permisos por rol (RN-SEG-08, decisión #58)', () => {
  it('RN-SEG-08: la matriz del código es la de «Enums y catálogos», sección 4', () => {
    const documento = matrizDelDocumento();
    for (const [clave, roles] of Object.entries(PENDIENTES)) {
      const fila = documento.get(clave);
      expect(fila, `${clave} debe estar en el documento`).toBeDefined();
      for (const r of roles) {
        expect(fila?.[ROLES.indexOf(r)], `${clave}/${r} ya no está pendiente`).not.toBeNull();
        if (fila) fila[ROLES.indexOf(r)] = null;
      }
    }
    expect(documento.size).toBe(43);
    const codigo = new Map(
      Object.entries(MATRIZ_PERMISOS).map(([clave, fila]) => [
        clave,
        ROLES.map((r) => (fila as Partial<Record<string, string>>)[r] ?? null),
      ]),
    );
    expect(codigo).toEqual(documento);
    for (const fila of documento.values()) {
      for (const alcance of fila) if (alcance !== null) expect(ALCANCES).toContain(alcance);
    }
  });

  it('RN-SEG-08: un rol sin el permiso no tiene alcance (403 SIN_PERMISO)', () => {
    expect(alcanceParaPermiso([rol('trabajador')], 'usuario.ver')).toBeNull();
    expect(alcanceParaPermiso([rol('admin_empresa')], 'empresa.suspender')).toBeNull();
    expect(alcanceParaPermiso([], 'usuario.ver')).toBeNull();
  });

  it('RN-SEG-08: cada rol ejerce el permiso con su alcance', () => {
    const casos: [RolAsignado, string][] = [
      [rol('supervisor', { sede_id: SEDE_LIMA }), 'sede'],
      [rol('admin_empresa'), 'empresa'],
      [rol('admin_aseguradora'), 'aseguradora'],
      [rol('superadmin'), 'todo'],
    ];
    for (const [asignado, alcance] of casos) {
      expect(alcanceParaPermiso([asignado], 'usuario.ver'), asignado.clave).toBe(alcance);
    }
    expect(alcanceParaPermiso([rol('trabajador')], 'certificado.ver')).toBe('propio');
  });

  it('decisión #58: el supervisor sin sede no tiene alcance (falla cerrado)', () => {
    expect(alcanceParaPermiso([rol('supervisor')], 'calificacion.ver')).toBeNull();
    expect(alcanceParaRoles([rol('supervisor')], ['supervisor'])).toBeNull();
  });

  it('RN-ACT-10: el supervisor aprueba solicitudes solo si el admin lo habilitó', () => {
    const sinHabilitar = rol('supervisor', { sede_id: SEDE_LIMA });
    const habilitado = rol('supervisor', { sede_id: SEDE_LIMA, aprueba_activacion: true });
    expect(alcanceParaPermiso([sinHabilitar], 'activacion.aprobar')).toBeNull();
    expect(alcanceParaPermiso([habilitado], 'activacion.aprobar')).toBe('sede');
    // La habilitación no da otros permisos.
    expect(alcanceParaPermiso([habilitado], 'usuario.gestionar')).toBeNull();
  });

  it('decisión #58: los permisos de varios roles se suman y vale el mayor alcance', () => {
    const roles = [rol('trabajador'), rol('supervisor', { sede_id: SEDE_LIMA })];
    expect(alcanceParaPermiso(roles, 'certificado.ver')).toBe('propio');
    expect(alcanceParaPermiso(roles, 'usuario.ver')).toBe('sede');
    expect(alcanceParaPermiso([...roles, rol('admin_empresa')], 'usuario.ver')).toBe('empresa');
  });

  it('CP-SEG-10: las sedes del supervisor son las de sus roles con alcance de sede', () => {
    const roles = [
      rol('supervisor', { sede_id: SEDE_CALLAO }),
      rol('supervisor', { sede_id: SEDE_LIMA }),
      rol('supervisor', { sede_id: SEDE_LIMA }),
      rol('trabajador'),
    ];
    expect(sedesParaPermiso(roles, 'calificacion.ver')).toEqual([SEDE_LIMA, SEDE_CALLAO].sort());
    expect(sedesParaPermiso(roles, 'usuario.gestionar')).toEqual([]);
  });

  it('funciones sin clave de permiso: alcance del rol permitido', () => {
    const roles = [rol('trabajador'), rol('supervisor', { sede_id: SEDE_LIMA })];
    expect(alcanceParaRoles(roles, ['trabajador'])).toBe('propio');
    expect(alcanceParaRoles(roles, ['trabajador', 'supervisor', 'admin_empresa'])).toBe('sede');
    expect(alcanceParaRoles([rol('admin_aseguradora')], ['trabajador'])).toBeNull();
  });

  it('CP-USR-22, RN-USR-08: solo el superadmin gestiona el equipo de la consola', () => {
    expect(alcanceParaPermiso([rol('superadmin')], 'equipo.gestionar')).toBe('todo');
    for (const r of [
      rol('trabajador'),
      rol('supervisor', { sede_id: SEDE_LIMA }),
      rol('admin_empresa'),
      rol('admin_aseguradora'),
    ]) {
      expect(alcanceParaPermiso([r], 'equipo.gestionar'), r.clave).toBeNull();
    }
  });

  it('reconoce solo las claves del catálogo', () => {
    expect(esClavePermiso('usuario.ver')).toBe(true);
    expect(esClavePermiso('rol.crear')).toBe(false);
    expect(esClavePermiso('toString')).toBe(false);
  });
});
