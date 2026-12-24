/**
 * GET /plantillas-correo de mentira (T-135 #562) a partir del catálogo real, con lo que ve y puede
 * cada rol (RN-NOT-08).
 */
import {
  CATALOGO_CORREOS,
  ejemploCorreo,
  type PlantillaCorreo,
  variablesDeCorreo,
} from '@novit/reglas';
import type { ListaPlantillas, Plantilla } from '../app/admin/plantillas-correo/api';

export type RolQueConsulta = 'superadmin' | 'admin_aseguradora' | 'admin_empresa';

const SUYAS: Record<RolQueConsulta, readonly string[]> = {
  superadmin: [
    'trabajador',
    'supervisor',
    'admin_empresa',
    'admin_aseguradora',
    'superadmin',
    'todos',
  ],
  admin_aseguradora: ['admin_aseguradora'],
  admin_empresa: ['trabajador', 'supervisor', 'admin_empresa'],
};

export function plantillaFalsa(p: PlantillaCorreo, rol: RolQueConsulta): Plantilla {
  const suya = SUYAS[rol].includes(p.rol);
  const usadas = variablesDeCorreo(`${p.asunto}\n${p.mensaje}\n${p.boton ?? ''}`);
  return {
    clave: p.clave,
    rol: p.rol,
    nombre: p.nombre,
    cuando: p.cuando,
    diseno: p.diseno,
    saludo: p.saludo,
    fija: p.fija,
    nueva: p.nueva,
    nota: p.nota,
    asunto: p.asunto,
    mensaje: p.mensaje,
    boton: p.boton,
    original: { asunto: p.asunto, mensaje: p.mensaje, boton: p.boton, config: p.config },
    activa: p.fija || p.inicia,
    config: p.config,
    variables: p.saludo && !usadas.includes('nombre') ? ['nombre', ...usadas] : usadas,
    ejemplo: ejemploCorreo(p),
    puede: {
      editar_texto: rol === 'superadmin',
      activar: suya && !p.fija,
      configurar: suya && p.config !== null,
    },
  };
}

export function listaFalsa(rol: RolQueConsulta, sePuedeApagar = false): ListaPlantillas {
  return {
    modo_pruebas: {
      activo: true,
      correo: rol === 'superadmin' ? 'pruebas@novit.test' : 'p***@novit.test',
      se_puede_apagar: rol === 'superadmin' && sePuedeApagar,
    },
    plantillas: CATALOGO_CORREOS.filter((p) => p.rol === 'todos' || SUYAS[rol].includes(p.rol)).map(
      (p) => plantillaFalsa(p, rol),
    ),
  };
}
