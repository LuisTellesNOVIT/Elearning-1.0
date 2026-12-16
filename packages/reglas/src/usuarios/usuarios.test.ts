import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  admiteReenvioInvitacion,
  claveNombre,
  correoObligatorio,
  dejaSinAdmin,
  dejaSinSuperadmin,
  esRolDeEquipo,
  MENSAJE_CELULAR_INVALIDO,
  MENSAJE_CORREO_INVALIDO,
  MENSAJE_CORREO_LIMITE,
  MENSAJE_DNI_INVALIDO,
  MENSAJE_DOCUMENTO_DUPLICADO,
  MENSAJE_LIMITE_REENVIO,
  MENSAJE_PROPIO_ACCESO,
  MENSAJE_SUPERVISOR_SIN_CORREO,
  MENSAJE_SUPERVISOR_SIN_SEDE,
  MENSAJE_ULTIMO_ADMIN,
  MENSAJE_ULTIMO_SUPERADMIN,
  mensajeEstructuraConUsuarios,
  normalizarApellido,
  normalizarCelular,
  normalizarCorreo,
  normalizarDocumento,
  normalizarNombreEstructura,
  normalizarNombres,
  puedeEliminarEstructura,
  rolesIguales,
  transicionUsuario,
  TRANSICIONES_USUARIO,
  validarContacto,
  validarRoles,
} from './index.js';

const RN = readFileSync(
  resolve(
    import.meta.dirname,
    '../../../../docs/especificacion/especificacion/06-reglas-de-negocio-y-validacion.md',
  ),
  'utf8',
);
const ME = readFileSync(
  resolve(
    import.meta.dirname,
    '../../../../docs/especificacion/especificacion/08-maquinas-de-estado.md',
  ),
  'utf8',
);

const SEDE = '7d1c9a52-3b4e-4f6a-8b7c-1d2e3f4a5b6c';

describe('Mensajes exactos de 06-reglas-de-negocio-y-validacion.md', () => {
  it.each([
    ['RN-USR-01', MENSAJE_DNI_INVALIDO],
    ['RN-USR-01', MENSAJE_DOCUMENTO_DUPLICADO],
    ['RN-USR-03', MENSAJE_CORREO_INVALIDO],
    ['RN-USR-03', MENSAJE_CORREO_LIMITE],
    ['RN-USR-04', MENSAJE_CELULAR_INVALIDO],
    ['RN-USR-05', MENSAJE_LIMITE_REENVIO],
    ['RN-USR-08', MENSAJE_PROPIO_ACCESO],
    ['RN-USR-09', MENSAJE_ULTIMO_ADMIN],
    ['RN-USR-08', MENSAJE_ULTIMO_SUPERADMIN],
  ])('%s usa «%s»', (regla, mensaje) => {
    const fila = RN.split('\n').find((l) => l.startsWith(`| **${regla}**`)) ?? '';
    expect(fila).toContain(mensaje);
  });

  it('RN-ORG-05 sigue el texto de la regla para la sede', () => {
    const fila = RN.split('\n').find((l) => l.startsWith('| **RN-ORG-05**')) ?? '';
    expect(fila).toContain('Hay N trabajadores en esta sede. Reasígnalos antes de eliminarla.');
    expect(mensajeEstructuraConUsuarios('sede', 3)).toBe(
      'Hay 3 trabajadores en esta sede. Reasígnalos antes de eliminarla.',
    );
  });
});

describe('RN-USR-01 · documento', () => {
  it('RN-USR-01 DNI de exactamente 8 dígitos', () => {
    expect(normalizarDocumento('dni', '41671945')).toEqual({ ok: true, valor: '41671945' });
    expect(normalizarDocumento('dni', ' 41671945 ')).toEqual({ ok: true, valor: '41671945' });
    for (const malo of ['4167194', '416719450', '4167194A', '']) {
      expect(normalizarDocumento('dni', malo)).toEqual({
        ok: false,
        error: { regla: 'RN-USR-01', codigo: 'VALIDACION', mensaje: MENSAJE_DNI_INVALIDO },
      });
    }
  });

  it('RN-USR-01 CE de 9 a 12 y pasaporte de 6 a 12 alfanuméricos, en mayúscula', () => {
    expect(normalizarDocumento('ce', '00123456k')).toEqual({ ok: true, valor: '00123456K' });
    expect(normalizarDocumento('ce', '12345678').ok).toBe(false);
    expect(normalizarDocumento('ce', '1234567890123').ok).toBe(false);
    expect(normalizarDocumento('pasaporte', 'ab1234')).toEqual({ ok: true, valor: 'AB1234' });
    expect(normalizarDocumento('pasaporte', 'AB123').ok).toBe(false);
    expect(normalizarDocumento('pasaporte', 'AB-12345').ok).toBe(false);
  });
});

describe('RN-USR-02 · nombres y apellidos', () => {
  it('RN-USR-02 acepta tildes, ñ, apóstrofe, guion y espacios', () => {
    expect(normalizarNombres('  María  José ')).toEqual({ ok: true, valor: 'María José' });
    expect(normalizarApellido("D'Ángelo-Ñañez").ok).toBe(true);
  });

  it('RN-USR-02 rechaza números, símbolos, 1 carácter y más del largo máximo', () => {
    expect(normalizarNombres('Juan2').ok).toBe(false);
    expect(normalizarNombres('J').ok).toBe(false);
    expect(normalizarNombres('Ana@').ok).toBe(false);
    expect(normalizarNombres('a'.repeat(81)).ok).toBe(false);
    expect(normalizarApellido('a'.repeat(41)).ok).toBe(false);
    expect(normalizarApellido('a'.repeat(40)).ok).toBe(true);
  });
});

describe('RN-USR-03 · correo', () => {
  it('RN-USR-03 se guarda en minúscula', () => {
    expect(normalizarCorreo(' Rosa.Quispe@Andina.PE ')).toEqual({
      ok: true,
      valor: 'rosa.quispe@andina.pe',
    });
  });

  it.each(['rosa', 'rosa@', 'rosa@andina', '@andina.pe', 'ro sa@andina.pe', 'rosa..q@andina.pe'])(
    'RN-USR-03 rechaza «%s» con «Ingresa un correo válido.»',
    (malo) => {
      const r = normalizarCorreo(malo);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.mensaje).toBe(MENSAJE_CORREO_INVALIDO);
    },
  );

  it('RN-USR-03 obligatorio salvo para el nivel operativo sin rol de supervisión o administración', () => {
    expect(correoObligatorio('operativo', ['trabajador'])).toBe(false);
    for (const nivel of ['supervision', 'jefatura', 'gerencia'] as const) {
      expect(correoObligatorio(nivel, ['trabajador'])).toBe(true);
    }
    expect(correoObligatorio('operativo', ['trabajador', 'admin_empresa'])).toBe(true);
    expect(correoObligatorio('operativo', ['supervisor'])).toBe(true);
  });
});

describe('RN-USR-04 · celular peruano', () => {
  it('RN-USR-04 acepta 9 dígitos que empiezan con 9 y lo guarda como +519XXXXXXXX', () => {
    expect(normalizarCelular('987654321')).toEqual({ ok: true, valor: '+51987654321' });
  });

  it('RN-USR-04 / CP-USR-04 rechaza 887001001 con el mensaje exacto', () => {
    expect(normalizarCelular('887001001')).toEqual({
      ok: false,
      error: { regla: 'RN-USR-04', codigo: 'VALIDACION', mensaje: MENSAJE_CELULAR_INVALIDO },
    });
  });

  it.each(['98765432', '9876543210', '98765432a', '', ' 987654321'])(
    'RN-USR-04 rechaza «%s» (longitud o caracteres inválidos)',
    (valor) => {
      expect(normalizarCelular(valor).ok).toBe(false);
    },
  );
});

describe('RN-USR-03 y RN-USR-04 · contacto en el alta', () => {
  it('CP-USR-01 operario sin correo con celular: válido', () => {
    const r = validarContacto({
      email: '',
      celular: '987001001',
      nivel: 'operativo',
      roles: ['trabajador'],
    });
    expect(r.ok && r.valor).toEqual({ email: null, celular: '+51987001001' });
  });

  it('CP-USR-02 gerente sin correo: «Ingresa un correo válido.» en el campo email', () => {
    const r = validarContacto({
      email: null,
      celular: '987001001',
      nivel: 'gerencia',
      roles: ['trabajador'],
    });
    expect(r.ok).toBe(false);
    expect(r.errores).toEqual([
      { campo: 'email', regla: 'RN-USR-03', mensaje: MENSAJE_CORREO_INVALIDO },
    ]);
  });

  it('RN-USR-04 sin correo ni celular: el celular es obligatorio', () => {
    const r = validarContacto({
      email: '',
      celular: '',
      nivel: 'operativo',
      roles: ['trabajador'],
    });
    expect(r.errores).toEqual([
      { campo: 'celular', regla: 'RN-USR-04', mensaje: MENSAJE_CELULAR_INVALIDO },
    ]);
  });

  it('RN-USR-04 con correo el celular es opcional', () => {
    const r = validarContacto({
      email: 'jefe@andina.pe',
      celular: undefined,
      nivel: 'jefatura',
      roles: ['trabajador'],
    });
    expect(r.ok && r.valor).toEqual({ email: 'jefe@andina.pe', celular: null });
  });
});

describe('RN-ORG-04 y RN-ORG-05 · sedes, áreas y puestos', () => {
  it('RN-ORG-04 nombre de 2 a 80 caracteres', () => {
    expect(normalizarNombreEstructura('  Planta   Lima ')).toEqual({
      ok: true,
      valor: 'Planta Lima',
    });
    expect(normalizarNombreEstructura('A').ok).toBe(false);
    expect(normalizarNombreEstructura('a'.repeat(81)).ok).toBe(false);
  });

  it('RN-ORG-04 compara sin mayúsculas ni tildes', () => {
    expect(claveNombre('Logística')).toBe(claveNombre('LOGISTICA'));
    expect(claveNombre('Plánta Lima')).toBe(claveNombre('planta lima'));
  });

  it('RN-ORG-05 bloquea con usuarios asignados y usa el singular con 1', () => {
    expect(puedeEliminarEstructura('sede', 0).ok).toBe(true);
    expect(puedeEliminarEstructura('sede', 2)).toEqual({
      ok: false,
      error: {
        regla: 'RN-ORG-05',
        codigo: 'CONFLICTO',
        mensaje: 'Hay 2 trabajadores en esta sede. Reasígnalos antes de eliminarla.',
      },
    });
    expect(mensajeEstructuraConUsuarios('puesto', 1)).toBe(
      'Hay 1 trabajador en este puesto. Reasígnalo antes de eliminarlo.',
    );
    expect(mensajeEstructuraConUsuarios('area', 4)).toBe(
      'Hay 4 trabajadores en esta área. Reasígnalos antes de eliminarla.',
    );
  });
});

describe('Roles y estados del usuario', () => {
  it('RN-USR-08 el admin_empresa no asigna admin_aseguradora ni superadmin', () => {
    for (const clave of ['admin_aseguradora', 'superadmin', 'otro']) {
      const r = validarRoles([{ clave }], true);
      expect(!r.ok && r.error.codigo).toBe('SIN_PERMISO');
    }
  });

  it('decisión #58 y #38: el supervisor lleva sede y correo verificado', () => {
    expect(validarRoles([{ clave: 'supervisor' }], true)).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJE_SUPERVISOR_SIN_SEDE },
    });
    expect(validarRoles([{ clave: 'supervisor', sede_id: SEDE }], false)).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJE_SUPERVISOR_SIN_CORREO },
    });
    expect(
      validarRoles(
        [
          { clave: 'trabajador', sede_id: SEDE },
          { clave: 'supervisor', sede_id: SEDE, aprueba_activacion: true },
        ],
        true,
      ),
    ).toEqual({
      ok: true,
      valor: [
        { clave: 'trabajador', sede_id: null, aprueba_activacion: false },
        { clave: 'supervisor', sede_id: SEDE, aprueba_activacion: true },
      ],
    });
    expect(validarRoles([{ clave: 'admin_empresa', aprueba_activacion: true }], true).ok).toBe(
      false,
    );
    expect(validarRoles([], true).ok).toBe(false);
    expect(validarRoles([{ clave: 'trabajador' }, { clave: 'trabajador' }], true).ok).toBe(false);
  });

  it('rolesIguales no depende del orden', () => {
    const a = [
      { clave: 'trabajador' as const, sede_id: null, aprueba_activacion: false },
      { clave: 'admin_empresa' as const, sede_id: null, aprueba_activacion: false },
    ];
    expect(rolesIguales(a, [...a].reverse())).toBe(true);
    expect(rolesIguales(a, a.slice(0, 1))).toBe(false);
  });

  it('RN-USR-09 no deja a la empresa sin admin activo', () => {
    expect(
      dejaSinAdmin({
        esAdminActivoHoy: true,
        seguiraSiendoAdminActivo: false,
        otrosAdminsActivos: 0,
      }),
    ).toEqual({
      ok: false,
      error: { regla: 'RN-USR-09', codigo: 'CONFLICTO', mensaje: MENSAJE_ULTIMO_ADMIN },
    });
    expect(
      dejaSinAdmin({
        esAdminActivoHoy: true,
        seguiraSiendoAdminActivo: false,
        otrosAdminsActivos: 1,
      }).ok,
    ).toBe(true);
    expect(
      dejaSinAdmin({
        esAdminActivoHoy: false,
        seguiraSiendoAdminActivo: false,
        otrosAdminsActivos: 0,
      }).ok,
    ).toBe(true);
  });

  it('RN-USR-08 (P-157 #321, CP-USR-24): no deja a la plataforma sin superadmin activo', () => {
    expect(dejaSinSuperadmin({ esSuperadminActivoHoy: true, otrosSuperadminsActivos: 0 })).toEqual({
      ok: false,
      error: { regla: 'RN-USR-08', codigo: 'CONFLICTO', mensaje: MENSAJE_ULTIMO_SUPERADMIN },
    });
    expect(dejaSinSuperadmin({ esSuperadminActivoHoy: true, otrosSuperadminsActivos: 1 }).ok).toBe(
      true,
    );
    // Un superadmin invitado o un admin de aseguradora no cuentan para el mínimo.
    expect(dejaSinSuperadmin({ esSuperadminActivoHoy: false, otrosSuperadminsActivos: 0 }).ok).toBe(
      true,
    );
  });

  it('HU-S06 (P-157 #321): el equipo de la consola son los admin_aseguradora y los superadmin', () => {
    expect(esRolDeEquipo('admin_aseguradora')).toBe(true);
    expect(esRolDeEquipo('superadmin')).toBe(true);
    for (const otro of ['trabajador', 'supervisor', 'admin_empresa', '', null, 3]) {
      expect(esRolDeEquipo(otro)).toBe(false);
    }
  });

  it('08 · las transiciones de usuario.estado son las de la máquina de estados', () => {
    const seccion = ME.slice(ME.indexOf('## Usuario · `usuario.estado`'));
    const filas = seccion
      .slice(0, seccion.indexOf('\n## ', 5))
      .split('\n')
      .filter((l) => /^\| `\w+` \| `\w+` \|/.test(l))
      .map((l) =>
        l
          .split('|')
          .slice(1, 3)
          .map((c) => c.trim().replaceAll('`', '')),
      );
    const esperado = Object.entries(TRANSICIONES_USUARIO).flatMap(([de, as]) =>
      as.map((a) => [de, a]),
    );
    expect(filas.sort()).toEqual(esperado.sort());
  });

  it('08 · desactivar a un inactivo es TRANSICION_INVALIDA', () => {
    expect(transicionUsuario('inactivo', 'inactivo')).toMatchObject({
      ok: false,
      error: { codigo: 'TRANSICION_INVALIDA' },
    });
    for (const de of ['pre_matriculado', 'invitado', 'activo', 'bloqueado'] as const) {
      expect(transicionUsuario(de, 'inactivo').ok).toBe(true);
    }
  });
});

describe('RN-USR-05 (P-168 #368) · a quién se le reenvía la invitación', () => {
  const base = { roles: ['trabajador'], tiene_contrasena: false };

  it('RN-USR-05: al invitado, como siempre', () => {
    expect(admiteReenvioInvitacion({ ...base, estado: 'invitado' })).toBe(true);
  });

  it('RN-USR-05 P-168: al admin_empresa activo sin contraseña (solo PIN)', () => {
    expect(
      admiteReenvioInvitacion({
        estado: 'activo',
        roles: ['trabajador', 'admin_empresa'],
        tiene_contrasena: false,
      }),
    ).toBe(true);
  });

  it('RN-USR-05 P-168: no al trabajador activo con PIN ni al admin activo con contraseña', () => {
    expect(admiteReenvioInvitacion({ ...base, estado: 'activo' })).toBe(false);
    expect(
      admiteReenvioInvitacion({
        estado: 'activo',
        roles: ['admin_empresa'],
        tiene_contrasena: true,
      }),
    ).toBe(false);
  });

  it('RN-USR-05 P-168: no al pre_matriculado, bloqueado ni inactivo, aunque sea admin sin contraseña', () => {
    for (const estado of ['pre_matriculado', 'bloqueado', 'inactivo']) {
      expect(
        admiteReenvioInvitacion({ estado, roles: ['admin_empresa'], tiene_contrasena: false }),
      ).toBe(false);
    }
  });
});
