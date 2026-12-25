import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  CATALOGO_CORREOS,
  DESTINOS_CORREO,
  MATRIZ_PERMISOS,
  type ClavePermiso,
  type RolCorreo,
} from '@novit/reglas';
import { menuAdmin, menuConsola, menuTrabajador, type OpcionMenu } from '@novit/ui';
import { describe, expect, it } from 'vitest';

/** Rutas de apps/web/app, sin los grupos «(…)», con cada parámetro como «[]». */
function rutas(carpeta: string, prefijo = ''): string[] {
  return [
    ...(existsSync(join(carpeta, 'page.tsx')) ? [prefijo === '' ? '/' : prefijo] : []),
    ...readdirSync(carpeta, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .flatMap((d) =>
        rutas(
          join(carpeta, d.name),
          d.name.startsWith('(') ? prefijo : `${prefijo}/${d.name.replace(/^\[.*\]$/, '[]')}`,
        ),
      ),
  ];
}
const EXISTENTES = new Set(rutas(import.meta.dirname));
const soloRuta = (r: string): string => (r.split(/[?#]/)[0] ?? '').replace(/\{\w+\}/g, '[]');

const MENU: Partial<Record<RolCorreo, readonly OpcionMenu[]>> = {
  trabajador: menuTrabajador,
  supervisor: menuAdmin,
  admin_empresa: menuAdmin,
  admin_aseguradora: menuConsola,
  superadmin: menuConsola,
};
/** Páginas del trabajador o públicas que no están en su menú. */
const FUERA_DEL_MENU = new Set(['/cursos/[]', '/encuestas/[]', '/repasos/[]', '/verificar/[]']);

describe('T-135 (#562): el botón de cada correo lleva a la página de su asunto', () => {
  it.each(CATALOGO_CORREOS.map((p) => [p.clave, p] as const))('%s', (clave, p) => {
    const d = DESTINOS_CORREO[clave];
    if (p.boton === null) {
      expect(d).toBeUndefined();
      return;
    }
    expect(d).toBeDefined();
    if (d?.tipo !== 'pagina') return;
    expect(d.lista).not.toMatch(/[{}]/);
    for (const ruta of [soloRuta(d.ruta), soloRuta(d.lista)]) {
      expect(EXISTENTES, ruta).toContain(ruta);
      // Los repasos por responder están en Inicio («¿Te acuerdas?», T-160 #601).
      if (clave !== 'repaso_disponible' || ruta !== '/inicio')
        expect(['/', '/ingresar', '/inicio', '/consola']).not.toContain(ruta);
      // exportacion_lista es de quien pidió el archivo, de cualquier rol.
      if (p.rol === 'todos' || FUERA_DEL_MENU.has(ruta)) continue;
      const opcion = (MENU[p.rol] ?? []).find(
        (o) => ruta === o.ruta || ruta.startsWith(`${o.ruta}/`),
      );
      expect(opcion, `${ruta} en el menú de ${p.rol}`).toBeDefined();
      if (opcion?.permiso == null) continue;
      const fila = MATRIZ_PERMISOS[opcion.permiso as ClavePermiso];
      expect(Object.keys(fila), `${p.rol} abre ${ruta}`).toContain(p.rol);
    }
  });

  it('no hay destinos de correos que no existen', () => {
    const claves = new Set(CATALOGO_CORREOS.map((p) => p.clave));
    expect(Object.keys(DESTINOS_CORREO).filter((c) => !claves.has(c))).toEqual([]);
  });
});
