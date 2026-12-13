import type { Configuracion } from '../configuracion/configuracion.js';

/** Lo que la base dice del usuario con el que conecta la API (#149). */
export interface RolConexion {
  /** Nombre del usuario conectado (nunca la URL ni la clave). */
  usuario: string;
  /** Es dueño de alguna tabla del esquema, directamente o por pertenecer al rol dueño. */
  dueno: boolean;
  /** Es superusuario o tiene BYPASSRLS, él o un rol al que pertenece: la RLS no le aplicaría. */
  saltaRls: boolean;
}

export type DecisionRolConexion =
  { tipo: 'ok' } | { tipo: 'aviso'; mensaje: string } | { tipo: 'error'; mensaje: string };

/**
 * #149 (hallazgo N2 de la revisión de calidad de la etapa 0, #93): la API debe conectar con
 * `novit_api` (#142), que no es dueño de las tablas ni salta la RLS. En producción, conectar con un
 * usuario que sí lo hace la deja sin aislamiento por empresa si una consulta se salta el contexto,
 * así que la API se niega a arrancar. En `pruebas` solo avisa, porque las vistas previas de Vercel
 * conectan como dueño. En `local` no se comprueba.
 *
 * El mensaje nombra al usuario, nunca la URL de conexión.
 */
export function decidirRolConexion(
  rol: RolConexion,
  entorno: Configuracion['APP_ENTORNO'],
): DecisionRolConexion {
  const motivos: string[] = [];
  if (rol.dueno) motivos.push('es dueño de las tablas');
  if (rol.saltaRls) motivos.push('es superusuario o tiene BYPASSRLS');
  if (motivos.length === 0 || entorno === 'local') return { tipo: 'ok' };
  const problema = `El usuario de la base de datos «${rol.usuario}» ${motivos.join(' y ')}: la RLS por empresa no lo aísla.`;
  if (entorno === 'produccion') {
    return {
      tipo: 'error',
      mensaje:
        `La API no arranca en producción. ${problema} ` +
        'Conecta con el rol novit_api (README, «Rol de conexión de la API», #142).',
    };
  }
  return {
    tipo: 'aviso',
    mensaje: `${problema} Se permite en «pruebas»; en producción la API no arrancaría (#149).`,
  };
}

/** Cuando no se puede consultar el rol: en producción no se arranca a ciegas. */
export function decidirSinRolConexion(entorno: Configuracion['APP_ENTORNO']): DecisionRolConexion {
  const problema = 'No se pudo comprobar con qué usuario conecta la API a la base de datos.';
  if (entorno === 'produccion') {
    return {
      tipo: 'error',
      mensaje: `La API no arranca en producción. ${problema} Revisa DATABASE_URL y que la base responda.`,
    };
  }
  if (entorno === 'local') return { tipo: 'ok' };
  return { tipo: 'aviso', mensaje: problema };
}
