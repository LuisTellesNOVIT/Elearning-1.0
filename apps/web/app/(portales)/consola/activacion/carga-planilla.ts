/**
 * Cliente y usuarios por Excel cuando Emifast no funcione (RN-INT-21, T-167 #614): revisar no
 * guarda nada; confirmar reenvía el mismo archivo con el id de esa revisión y el resultado se
 * consulta hasta que termine.
 */
import { pedir } from '../../../admin/usuarios/api';

export interface FilaObservada {
  fila: number;
  nro_documento: string;
  mensaje: string;
}

export interface RevisionPlanilla {
  cliente: {
    ruc: string;
    razon_social: string;
    rubro: string;
    nuevo: boolean;
    poliza: {
      numero: string;
      vigencia_desde: string;
      vigencia_hasta: string;
      nueva: boolean;
      vencida: boolean;
    };
    admin: 'se_invita' | 'ya_tiene' | 'sin_admin';
    admin_correo: string | null;
  };
  usuarios: {
    total: number;
    nuevos: number;
    actualizados: number;
    con_error: number;
    con_aviso: number;
    invitaciones: number;
  };
  errores: FilaObservada[];
  avisos: FilaObservada[];
  puede_confirmar: boolean;
  motivo: string | null;
}

export interface CargaPlanilla {
  id: string;
  estado: 'procesando' | 'terminada';
  empresa_id: string;
  razon_social: string;
  cliente_nuevo: boolean;
  admin_mensaje: string | null;
  total: number;
  procesados: number;
  nuevos: number;
  actualizados: number;
  con_error: number;
  con_aviso: number;
  url_errores: string | null;
}

export const PLANTILLA = '/plantillas/plantilla-cliente-y-usuarios.xlsx';
export const EJEMPLO = '/plantillas/ejemplo-cliente-y-usuarios.xlsx';

const RUTA = '/aseguradora/planilla-excel';

function formulario(archivo: File, campos: Record<string, string>): FormData {
  const datos = new FormData();
  for (const [clave, valor] of Object.entries(campos)) {
    if (valor !== '') datos.set(clave, valor);
  }
  datos.set('archivo', archivo);
  return datos;
}

export const revisarPlanilla = (archivo: File, aseguradoraId: string) =>
  pedir<RevisionPlanilla>(`${RUTA}/revision`, {
    method: 'POST',
    body: formulario(archivo, { aseguradora_id: aseguradoraId }),
  });

export const confirmarPlanilla = (archivo: File, aseguradoraId: string, confirmacionId: string) =>
  pedir<CargaPlanilla>(RUTA, {
    method: 'POST',
    body: formulario(archivo, { aseguradora_id: aseguradoraId, confirmacion_id: confirmacionId }),
  });

export const obtenerCarga = (id: string) => pedir<CargaPlanilla>(`${RUTA}/${id}`);

/** 2027-01-15 → 15/01/2027. */
export const diaMesAnio = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
