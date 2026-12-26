import { describe, expect, it } from 'vitest';
import {
  esRutaActiva,
  filtrarMenu,
  opcionOtroPortal,
  puedeEntrar,
  gruposMenu,
  menuAdmin,
  menuConsola,
  menuTrabajador,
  nombresIconos,
  opcionesMenuInferior,
  opcionesMenuMas,
  seccionesMenu,
  type OpcionMenu,
} from './index.js';

/**
 * Permisos de cada rol que usan los menús, según «Enums y catálogos» §4 (decisión #58).
 * El supervisor no tiene `activacion.aprobar` por defecto, pero sí `activacion.ver`.
 */
const permisosPorRol = {
  supervisor: [
    'tablero.ver',
    'activacion.ver',
    'usuario.ver',
    'calificacion.ver',
    'reporte.ver',
    'comunidad.moderar',
  ],
  admin_empresa: [
    'tablero.ver',
    'activacion.ver',
    'usuario.ver',
    'curso.gestionar',
    'banco.gestionar',
    'calificacion.ver',
    'ruta.gestionar',
    'automatizacion.gestionar',
    'plantilla.gestionar',
    'certificado.ver',
    'reporte.ver',
    'encuesta.ver_resultados',
    'comunidad.moderar',
    'comunidad.gestionar',
    'sso.gestionar',
    'empresa.configurar',
  ],
  admin_aseguradora: [
    'tablero.ver',
    'activacion.ver',
    'activacion.aseguradora',
    'lead.gestionar',
    'usuario.ver',
    'calificacion.ver',
    'reporte.ver',
    'encuesta.ver_resultados',
    'empresa.listar',
    'empresa.configurar',
    'plantilla.gestionar',
  ],
  superadmin: [
    'tablero.ver',
    'activacion.ver',
    'activacion.aseguradora',
    'lead.gestionar',
    'usuario.ver',
    'curso.gestionar',
    'banco.gestionar',
    'calificacion.ver',
    'ruta.gestionar',
    'automatizacion.gestionar',
    'plantilla.gestionar',
    'certificado.ver',
    'reporte.ver',
    'encuesta.ver_resultados',
    'sso.gestionar',
    'empresa.configurar',
    'empresa.listar',
    'integracion.gestionar',
    'equipo.gestionar',
  ],
};

const etiquetas = (opciones: readonly OpcionMenu[]) => opciones.map((o) => o.etiqueta);

describe('Menús de los tres portales (T-09 #56)', () => {
  it('portal del trabajador: las opciones del prototipo, sin «Mi plan» (fuera de alcance)', () => {
    expect(etiquetas(menuTrabajador)).toEqual([
      'Inicio',
      'Mis cursos',
      'Catálogo',
      'Comunidades',
      'Certificados',
      'Logros',
      'Rutas',
      'Mi rendimiento',
      'Perfil',
    ]);
    expect(etiquetas(filtrarMenu('trabajador', []))).toEqual(etiquetas(menuTrabajador));
  });

  it('portal del admin: el menú de la sección 5 con «Activación» bajo Tablero (5.14) y sin «Leads» (#120)', () => {
    expect(etiquetas(menuAdmin)).toEqual([
      'Tablero',
      'Activación',
      'Usuarios',
      'Cursos',
      'Contenido SCORM',
      'Banco de preguntas',
      'Calificaciones',
      'Rutas',
      'Automatizaciones',
      // T-160 (#601).
      'Prácticas',
      'Repasos',
      // T-135 (#562, RN-NOT-08).
      'Plantillas de correo',
      'Certificados',
      'Reportes',
      'Encuestas',
      'Comunidades',
      'Integraciones',
      'Personalización',
      // HU-T12 (#89, P-135 #256).
      'Mi perfil',
    ]);
  });

  it('consola: Tablero (#410), Clientes, Activación (6.6), Catálogo global (#120), Leads, Integraciones, Prácticas (#621), Repasos (#601), Plantillas de correo (#562), Equipo (#325) y Mi perfil (#89)', () => {
    expect(etiquetas(menuConsola)).toEqual([
      'Tablero',
      'Clientes',
      'Activación',
      'Catálogo global',
      'Leads',
      'Integraciones',
      'Prácticas',
      'Repasos',
      'Plantillas de correo',
      'Equipo',
      'Mi perfil',
    ]);
    expect(menuConsola.find((o) => o.etiqueta === 'Equipo')?.permiso).toBe('equipo.gestionar');
    expect(menuConsola.find((o) => o.etiqueta === 'Catálogo global')?.permiso).toBe(
      'curso.gestionar',
    );
  });

  it('las rutas no se repiten y cada ícono existe', () => {
    for (const menu of [menuTrabajador, menuAdmin, menuConsola]) {
      const rutas = menu.map((o) => o.ruta);
      expect(new Set(rutas).size).toBe(rutas.length);
      for (const opcion of menu) expect(nombresIconos).toContain(opcion.icono);
    }
  });

  it('nada de lo que está fuera de alcance aparece en los menús', () => {
    const todas = [...menuTrabajador, ...menuAdmin, ...menuConsola].map((o) =>
      o.etiqueta.toLowerCase(),
    );
    for (const prohibida of ['mi plan', 'licencias', 'pagos', 'planes', 'odoo', 'calendario']) {
      expect(todas.some((e) => e.includes(prohibida))).toBe(false);
    }
  });
});

describe('Permisos por rol en los menús (Enums y catálogos §4)', () => {
  it('admin_empresa: todo su menú', () => {
    expect(etiquetas(filtrarMenu('admin', permisosPorRol.admin_empresa))).toEqual(
      etiquetas(menuAdmin),
    );
  });

  it('#120: ningún rol ve «Leads» en el portal del admin', () => {
    for (const permisos of Object.values(permisosPorRol)) {
      expect(etiquetas(filtrarMenu('admin', permisos))).not.toContain('Leads');
    }
  });

  it('supervisor: solo lo que su sede le permite ver', () => {
    expect(etiquetas(filtrarMenu('admin', permisosPorRol.supervisor))).toEqual([
      'Tablero',
      'Activación',
      'Usuarios',
      'Calificaciones',
      'Prácticas',
      'Repasos',
      'Reportes',
      'Comunidades',
      'Mi perfil',
    ]);
  });

  it('CP-SEG-22, T-139 (#570): supervisor y trabajador en una cuenta: sin «Certificados» de gestión y con los dos portales', () => {
    const dual = { portal: 'admin' as const, roles: ['supervisor', 'trabajador'] };
    const permisos = [...permisosPorRol.supervisor, 'certificado.ver'];
    expect(etiquetas(filtrarMenu('admin', permisos, dual.roles))).not.toContain('Certificados');
    expect(
      etiquetas(filtrarMenu('admin', permisosPorRol.admin_empresa, ['admin_empresa'])),
    ).toContain('Certificados');
    expect(puedeEntrar(dual, 'trabajador')).toBe(true);
    expect(puedeEntrar(dual, 'consola')).toBe(false);
    expect(opcionOtroPortal(dual, 'admin').map((o) => o.ruta)).toEqual(['/mis-cursos']);
    expect(opcionOtroPortal(dual, 'trabajador').map((o) => o.ruta)).toEqual(['/admin/tablero']);
  });

  it('T-139 (#570): con un solo rol, un solo portal', () => {
    const supervisor = { portal: 'admin' as const, roles: ['supervisor'] };
    const trabajador = { portal: 'trabajador' as const, roles: ['trabajador'] };
    expect(puedeEntrar(supervisor, 'trabajador')).toBe(false);
    expect(puedeEntrar(trabajador, 'admin')).toBe(false);
    expect(opcionOtroPortal(supervisor, 'admin')).toEqual([]);
    expect(opcionOtroPortal(trabajador, 'trabajador')).toEqual([]);
  });

  it('T-50 (#361): «Comunidades» del admin con comunidad.moderar; no la ven el admin de aseguradora ni el superadmin', () => {
    expect(menuAdmin.find((o) => o.ruta === '/admin/comunidades')?.permiso).toBe(
      'comunidad.moderar',
    );
    expect(etiquetas(filtrarMenu('admin', permisosPorRol.admin_empresa))).toContain('Comunidades');
    expect(etiquetas(filtrarMenu('admin', permisosPorRol.admin_aseguradora))).not.toContain(
      'Comunidades',
    );
    expect(etiquetas(filtrarMenu('admin', permisosPorRol.superadmin))).not.toContain('Comunidades');
  });

  it('admin_aseguradora: consola sin Catálogo global ni Integraciones (solo el superadmin, #120)', () => {
    expect(etiquetas(filtrarMenu('consola', permisosPorRol.admin_aseguradora))).toEqual([
      'Tablero',
      'Clientes',
      'Activación',
      'Leads',
      'Prácticas',
      'Repasos',
      'Plantillas de correo',
      'Mi perfil',
    ]);
  });

  it('CP-REP-12 (T-69 #410): «Tablero» es la primera opción de la consola, con tablero.ver, para el superadmin y el admin de aseguradora', () => {
    const tablero = menuConsola[0];
    expect(tablero).toMatchObject({
      etiqueta: 'Tablero',
      ruta: '/consola/tablero',
      permiso: 'tablero.ver',
    });
    for (const rol of ['superadmin', 'admin_aseguradora'] as const) {
      expect(etiquetas(filtrarMenu('consola', permisosPorRol[rol]))[0]).toBe('Tablero');
    }
  });

  it('CP-USR-22: solo el superadmin ve «Equipo» en la consola o en su portal', () => {
    for (const [rol, permisos] of Object.entries(permisosPorRol)) {
      const ve =
        etiquetas(filtrarMenu('consola', permisos)).includes('Equipo') ||
        etiquetas(filtrarMenu('admin', permisos)).includes('Equipo');
      expect(ve, rol).toBe(rol === 'superadmin');
    }
  });

  it('superadmin: la consola completa, con Catálogo global', () => {
    const consola = etiquetas(filtrarMenu('consola', permisosPorRol.superadmin));
    expect(consola).toEqual(etiquetas(menuConsola));
    expect(consola).toContain('Catálogo global');
  });

  it('sin permisos, en el admin y en la consola solo queda «Mi perfil» (HU-T12 #89)', () => {
    expect(etiquetas(filtrarMenu('admin', []))).toEqual(['Mi perfil']);
    expect(etiquetas(filtrarMenu('consola', []))).toEqual(['Mi perfil']);
  });

  it('CP-USR-21: «Mi perfil» está en los tres portales para todos los roles (P-135 #256)', () => {
    expect(menuTrabajador.find((o) => o.ruta === '/perfil')?.permiso).toBeNull();
    expect(menuAdmin.find((o) => o.ruta === '/admin/perfil')?.permiso).toBeNull();
    expect(menuConsola.find((o) => o.ruta === '/consola/perfil')?.permiso).toBeNull();
  });
});

describe('Menú inferior y opción activa', () => {
  it('T-92 (#470): el menú inferior del trabajador tiene Inicio, Cursos, Catálogo y Certificados', () => {
    expect(opcionesMenuInferior(menuTrabajador).map((o) => o.etiquetaCorta)).toEqual([
      'Inicio',
      'Cursos',
      'Catálogo',
      'Certificados',
    ]);
  });

  it('T-92 (#470): «Más» lleva Comunidades, Logros, Rutas, Mi rendimiento y Perfil', () => {
    expect(etiquetas(opcionesMenuMas(menuTrabajador))).toEqual([
      'Comunidades',
      'Logros',
      'Rutas',
      'Mi rendimiento',
      'Perfil',
    ]);
  });
});

describe('T-92 (#470) · Menú del admin agrupado', () => {
  it('agrupa las mismas opciones en Resumen, Personas, Formación, Seguimiento y Empresa; «Mi perfil» al final', () => {
    const secciones = seccionesMenu(menuAdmin);
    expect(secciones.map((s) => [s.grupo, etiquetas(s.opciones)])).toEqual([
      ['Resumen', ['Tablero', 'Activación']],
      ['Personas', ['Usuarios', 'Comunidades']],
      ['Formación', ['Cursos', 'Contenido SCORM', 'Banco de preguntas', 'Calificaciones', 'Rutas']],
      [
        'Seguimiento',
        [
          'Automatizaciones',
          'Prácticas',
          'Repasos',
          'Plantillas de correo',
          'Certificados',
          'Reportes',
          'Encuestas',
        ],
      ],
      ['Empresa', ['Integraciones', 'Personalización']],
      [null, ['Mi perfil']],
    ]);
    // Mismas opciones: ninguna se pierde ni se repite.
    const todas = secciones.flatMap((s) => s.opciones);
    expect(todas).toHaveLength(menuAdmin.length);
    expect(new Set(todas)).toEqual(new Set(menuAdmin));
  });

  it('respeta los permisos: el supervisor solo ve los grupos con opciones que su sede le permite', () => {
    const secciones = seccionesMenu(filtrarMenu('admin', permisosPorRol.supervisor));
    expect(secciones.flatMap((s) => etiquetas(s.opciones))).toEqual(
      seccionesMenu(menuAdmin)
        .flatMap((s) => etiquetas(s.opciones))
        .filter((e) => etiquetas(filtrarMenu('admin', permisosPorRol.supervisor)).includes(e)),
    );
    expect(secciones.every((s) => s.opciones.length > 0)).toBe(true);
  });

  it('el trabajador y la consola no tienen grupos', () => {
    expect(seccionesMenu(menuTrabajador)).toEqual([{ grupo: null, opciones: [...menuTrabajador] }]);
    expect(seccionesMenu(menuConsola)).toEqual([{ grupo: null, opciones: [...menuConsola] }]);
    expect(gruposMenu).toEqual(['Resumen', 'Personas', 'Formación', 'Seguimiento', 'Empresa']);
  });

  it('marca activa la ruta exacta y sus subrutas, no las que solo empiezan igual', () => {
    expect(esRutaActiva('/rutas', '/rutas')).toBe(true);
    expect(esRutaActiva('/mis-cursos', '/mis-cursos/123')).toBe(true);
    expect(esRutaActiva('/admin/rutas', '/admin/rutas-extra')).toBe(false);
  });
});
