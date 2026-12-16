import { describe, expect, it } from 'vitest';
import {
  ETIQUETA_ESTADO_SCORM,
  type FilaLeccionScorm,
  filaPaqueteScorm,
} from './paquetes-scorm.service.js';

// T-49 (#340, P-161 #339): filas de «Contenido SCORM» (RN-CUR-10, CP-CUR-18).

const SUBIDO = new Date('2026-12-10T15:30:00Z');

function leccion(
  paquete: Partial<NonNullable<FilaLeccionScorm['recurso']>['paquetes'][number]> | null,
  empresa: { razon_social: string } | null = { razon_social: 'Empresa Andina S.A.C.' },
): FilaLeccionScorm {
  return {
    id: 'l1',
    titulo: 'Simulación de rescate',
    orden: 2,
    modulo: {
      orden: 1,
      curso: { id: 'c1', codigo: 'ALT2', titulo: 'Trabajos en altura', empresa },
    },
    recurso: {
      bytes: 48_234_112n,
      paquetes:
        paquete === null
          ? []
          : [
              {
                id: 'p1',
                estado: 'listo',
                version_scorm: 'v2004',
                error: null,
                creado_en: SUBIDO,
                ...paquete,
              },
            ],
    },
  };
}

describe('T-49 · Contenido SCORM (P-161, CP-CUR-18)', () => {
  it('CP-CUR-18: un paquete listo muestra curso, lección, versión, tamaño, fecha y estado', () => {
    expect(filaPaqueteScorm(leccion({}), false)).toEqual({
      id: 'p1',
      curso: { id: 'c1', codigo: 'ALT2', titulo: 'Trabajos en altura' },
      leccion: { id: 'l1', titulo: 'Simulación de rescate', modulo_orden: 1, orden: 2 },
      version_scorm: '2004',
      bytes: 48_234_112,
      subido_en: '2026-12-10T15:30:00.000Z',
      estado: { codigo: 'listo', etiqueta: 'Listo' },
      error: null,
      empresa: null,
    });
    expect(filaPaqueteScorm(leccion({ version_scorm: 'v1_2' }), false)?.version_scorm).toBe('1.2');
  });

  it('RN-CUR-10: mientras se procesa no muestra versión (la base guarda una provisional)', () => {
    const f = filaPaqueteScorm(leccion({ estado: 'procesando', version_scorm: 'v1_2' }), false);
    expect(f?.version_scorm).toBeNull();
    expect(f?.estado).toEqual({ codigo: 'procesando', etiqueta: 'Procesando' });
  });

  it('RN-CUR-10: con error muestra el motivo y sin versión', () => {
    const f = filaPaqueteScorm(
      leccion({ estado: 'error', error: 'El ZIP no tiene imsmanifest.xml en la raíz.' }),
      false,
    );
    expect(f?.version_scorm).toBeNull();
    expect(f?.error).toBe('El ZIP no tiene imsmanifest.xml en la raíz.');
    expect(f?.estado.etiqueta).toBe(ETIQUETA_ESTADO_SCORM.error);
  });

  it('RN-SEG-08: la empresa solo va para el superadmin; un curso general dice «Catálogo general»', () => {
    expect(filaPaqueteScorm(leccion({}), true)?.empresa).toBe('Empresa Andina S.A.C.');
    expect(filaPaqueteScorm(leccion({}, null), true)?.empresa).toBe('Catálogo general');
    expect(filaPaqueteScorm(leccion({}, null), false)?.empresa).toBeNull();
  });

  it('sin paquete no hay fila', () => {
    expect(filaPaqueteScorm(leccion(null), false)).toBeNull();
    expect(filaPaqueteScorm({ ...leccion({}), recurso: null }, false)).toBeNull();
  });
});
