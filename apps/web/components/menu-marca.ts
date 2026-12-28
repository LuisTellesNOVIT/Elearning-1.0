/**
 * Menú de cada portal según el tipo de aseguradora (T-173 #626). Una IAFAS no tiene pólizas SCTR,
 * planillas Emifast (Integraciones), charlas en obra, prácticas en el puesto ni leads de SCTR: esas opciones no se
 * muestran. Es solo comodidad, como `filtrarMenu`: los permisos los decide la API.
 */
import type { MarcaPortal } from '@novit/reglas';
import type { OpcionMenu } from '@novit/ui';
import { rutaSinRegistro } from '../lib/compania';

const SOLO_SEGUROS = new Set([
  '/admin/activacion',
  '/admin/practicas',
  '/admin/integraciones',
  '/consola/activacion',
  '/consola/practicas',
  '/consola/leads',
  '/consola/integraciones',
]);

/**
 * RN-SEG-15: una empresa cliente de la IAFAS ve cantidades; no tiene las pantallas que van persona por
 * persona en cada curso.
 */
const DE_EMPRESA_CLIENTE = new Set([
  '/admin/tablero',
  '/admin/usuarios',
  '/admin/rutas',
  '/admin/reportes',
  '/admin/personalizacion',
  '/admin/perfil',
]);

const ETIQUETAS_IAFAS: Readonly<Record<string, string>> = {
  '/consola/clientes': 'Planes y empresas',
};

/**
 * La sección de la consola no existe en la aseguradora de la persona: se llega escribiendo la dirección
 * o por un enlace guardado (T-177 #632). El superadmin lo resuelve al elegir compañía (compania.tsx).
 */
export const fueraDeMarca = (ruta: string, tipo: MarcaPortal['tipo'] | undefined): boolean =>
  tipo === 'iafas' && ruta.startsWith('/consola/') && SOLO_SEGUROS.has(rutaSinRegistro(ruta));

export function opcionesDeMarca(
  opciones: readonly OpcionMenu[],
  m: Pick<MarcaPortal, 'tipo' | 'empresaCliente'>,
  /** El superadmin administra también las integraciones de la plataforma (correo, WhatsApp). */
  deNovit = false,
): OpcionMenu[] {
  if (m.tipo !== 'iafas') return [...opciones];
  return opciones
    .filter((o) => !SOLO_SEGUROS.has(o.ruta) || (deNovit && o.ruta === '/consola/integraciones'))
    .filter(
      (o) =>
        m.empresaCliente !== true ||
        !o.ruta.startsWith('/admin/') ||
        DE_EMPRESA_CLIENTE.has(o.ruta),
    )
    .map((o) => ({
      ...o,
      etiqueta: ETIQUETAS_IAFAS[o.ruta] ?? o.etiqueta,
      // En el menú del plan, el grupo «Empresa» se llama como lo demás.
      ...(o.grupo === 'Empresa' && m.empresaCliente !== true
        ? { grupo: 'Seguimiento' as const }
        : {}),
    }));
}
