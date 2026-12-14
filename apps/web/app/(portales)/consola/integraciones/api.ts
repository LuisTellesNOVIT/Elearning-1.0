/**
 * Cliente de `/v1/integraciones` (HU-S04, #75; 07-api-rest.md §16). Usa el mismo `pedir` de la
 * administración: `/v1` en el mismo dominio con el token del inicio de sesión.
 */
import { ErrorApi, pedir } from '../../../admin/usuarios/api';

export { ErrorApi };

export type TipoIntegracion = 'correo' | 'whatsapp' | 'emifast' | 'token_2fa';
export type EstadoIntegracion = 'conectada' | 'requiere_revision' | 'desactivada';

export interface CampoIntegracion {
  clave: string;
  etiqueta: string;
  valor: string | null;
  editable: boolean;
  tipo: string;
  secreto: boolean;
  origen?: 'proveedor' | 'generado';
  ayuda?: string;
}

export interface FlujoIntegracion {
  clave: string;
  titulo: string;
  detalle: string;
  activo: boolean;
  editable: boolean;
}

export interface Integracion {
  id: string;
  tipo: TipoIntegracion;
  nombre: string;
  proveedor: string;
  descripcion: string;
  aseguradora_id: string | null;
  activa: boolean;
  estado: EstadoIntegracion;
  interruptor: boolean;
  ultima_prueba_en: string | null;
  ultima_prueba_ok: boolean | null;
  campos: CampoIntegracion[];
  verificaciones: { etiqueta: string; ok: boolean | null }[];
  titulo_flujos: string;
  flujos: FlujoIntegracion[];
  indicadores: { titulo: string; valor: string }[];
  actividad: { fecha: string; tono: 'ok' | 'alerta'; mensaje: string }[];
  puede_probar: boolean;
  puede_sincronizar: boolean;
  aviso: string | null;
}

/** Una corrida de sincronización con Emifast (RN-INT-14, RN-INT-15; HU-E01 #76). */
export interface Sincronizacion {
  id: string;
  origen: 'programada' | 'manual' | 'webhook';
  estado: 'pendiente' | 'procesando' | 'lista' | 'fallida';
  inicio: string;
  fin: string | null;
  empresas: number;
  altas: number;
  bajas: number;
  certificados_enviados: number;
  errores: number;
  detalle_errores?: { entidad: string; referencia: string; mensaje: string; resuelto: boolean }[];
}

export const ORIGEN_SINCRONIZACION: Record<Sincronizacion['origen'], string> = {
  programada: 'Programada',
  manual: 'Manual',
  webhook: 'Envío de Emifast',
};

const consulta = (i: Pick<Integracion, 'tipo' | 'aseguradora_id'>) =>
  i.tipo === 'emifast' && i.aseguradora_id !== null ? `?aseguradora_id=${i.aseguradora_id}` : '';

const enviar = <T>(ruta: string, metodo: 'PATCH' | 'POST', cuerpo: object = {}) =>
  pedir<T>(ruta, { method: metodo, body: JSON.stringify(cuerpo) });

export const apiIntegraciones = {
  listar: () => pedir<Integracion[]>('/integraciones'),
  actualizar: (
    i: Integracion,
    cambios: {
      activa?: boolean;
      config?: Record<string, unknown>;
      flujos?: { clave: string; activo: boolean }[];
    },
  ) => enviar<Integracion>(`/integraciones/${i.tipo}${consulta(i)}`, 'PATCH', cambios),
  probar: (i: Integracion) =>
    enviar<{ ok: boolean; mensaje: string; probada_en: string; estado: EstadoIntegracion }>(
      `/integraciones/${i.tipo}/probar${consulta(i)}`,
      'POST',
    ),
  rotar: (i: Integracion, campo: string, valor?: string) =>
    enviar<{ mensaje: string; anterior_vence_en?: string | null }>(
      `/integraciones/${i.tipo}/rotar${consulta(i)}`,
      'POST',
      valor === undefined ? { campo } : { campo, valor },
    ),
  sincronizar: (i: Integracion) =>
    enviar<Sincronizacion & { resueltos: number }>(
      `/integraciones/emifast/sincronizar${consulta(i)}`,
      'POST',
    ),
  sincronizaciones: (i: Integracion) =>
    pedir<Sincronizacion[]>(`/integraciones/emifast/sincronizaciones${consulta(i)}`),
  revelar: (i: Integracion, campo: string, codigo?: string) =>
    enviar<{ campo: string; valor: string }>(
      `/integraciones/${i.tipo}/revelar${consulta(i)}`,
      'POST',
      codigo === undefined ? { campo } : { campo, codigo },
    ),
};

/** «2026-12-14T15:12:00Z» → «14/12/2026 10:12» en hora de Lima. */
export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const ETIQUETA_ESTADO: Record<EstadoIntegracion, string> = {
  conectada: 'Conectado',
  requiere_revision: 'Requiere revisión',
  desactivada: 'Desactivado',
};

export const ICONO: Record<TipoIntegracion, string> = {
  correo: '✉️',
  whatsapp: '💬',
  emifast: '🔗',
  token_2fa: '🔐',
};
