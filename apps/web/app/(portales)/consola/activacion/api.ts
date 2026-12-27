/**
 * Cliente de «Activación por empresa» (HU-S05 #79; 07-api-rest.md §14): GET /aseguradora/activacion,
 * el envío de inclusiones a Emifast (el Excel, P-120 #219), el descarte y «Reenviar kit» (P-149
 * #295). Usa el mismo `pedir` de la administración: `/v1` en el mismo dominio con el token del
 * inicio de sesión.
 */
import { cabeceraCompania } from '../../../../lib/compania';
import { tokenVigente } from '../../../../lib/sesion';
import { ErrorApi, pedir } from '../../../admin/usuarios/api';

export { ErrorApi };

export type EstadoEmpresa = 'con_sello' | 'en_curso' | 'sin_arranque';

export interface EmpresaActivacion {
  empresa_id: string;
  razon_social: string;
  ruc: string;
  aseguradora: { id: string; nombre: string };
  poliza: { id: string; numero: string; emitida_en: string; dias_desde_emision: number };
  trabajadores_planilla: number;
  activados: number;
  porcentaje: number;
  fuera_de_planilla: number;
  estado: EstadoEmpresa;
  contacto: { nombre: string; email: string | null; celular: string | null } | null;
  tiene_enlace: boolean;
}

export interface Inclusion {
  id: string;
  estado: 'pendiente' | 'enviada_emifast';
  empresa_id: string;
  empresa: string;
  ruc: string;
  aseguradora: { id: string; nombre: string };
  tipo_documento: 'dni' | 'ce' | 'pasaporte';
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  cargo: string;
  sede: string;
  aprobada_en: string | null;
  enviada_en: string | null;
}

export interface ActivacionAseguradora {
  fecha_corte: string;
  alcance: 'aseguradora' | 'todo';
  indicadores: {
    empresas_con_poliza: number;
    emitidas_semana: number;
    pre_matriculados: number;
    activados: number;
    porcentaje: number;
    empresas_con_sello: number;
  };
  inclusiones: Inclusion[];
  empresas: EmpresaActivacion[];
}

export const ETIQUETA_ESTADO: Record<EstadoEmpresa, string> = {
  con_sello: 'Con sello',
  en_curso: 'En curso',
  sin_arranque: 'Sin arranque',
};

export const TIPO_DOCUMENTO: Record<Inclusion['tipo_documento'], string> = {
  dni: 'DNI',
  ce: 'CE',
  pasaporte: 'Pasaporte',
};

export const obtenerActivacion = () => pedir<ActivacionAseguradora>('/aseguradora/activacion');

export const descartarInclusion = (id: string, motivo: string) =>
  pedir<{ id: string; estado: 'descartado' }>(`/aseguradora/inclusiones/${id}/descartar`, {
    method: 'POST',
    body: JSON.stringify({ motivo }),
  });

export const reenviarKit = (empresaId: string) =>
  pedir<{ destinatarios: number; mensaje: string }>(`/aseguradora/empresas/${empresaId}/kit`, {
    method: 'POST',
    body: JSON.stringify({}),
  });

/**
 * «Enviar a Emifast para cotizar inclusión»: la API marca las inclusiones y devuelve el Excel, que
 * se descarga con el nombre que indica (RN-ACT-11, P-120 #219).
 */
export async function enviarAEmifast(ids: readonly string[]): Promise<string> {
  const sesion = await tokenVigente();
  let respuesta: Response;
  try {
    respuesta = await fetch('/v1/aseguradora/inclusiones/enviar-emifast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(sesion === null ? {} : { authorization: `Bearer ${sesion.token}` }),
        ...cabeceraCompania(),
      },
      body: JSON.stringify({ ids }),
      credentials: 'same-origin',
    });
  } catch {
    throw new ErrorApi(
      0,
      'SIN_CONEXION',
      'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
    );
  }
  if (!respuesta.ok) {
    const cuerpo = (await respuesta.json().catch(() => null)) as {
      error?: { codigo?: string; mensaje?: string };
    } | null;
    throw new ErrorApi(
      respuesta.status,
      cuerpo?.error?.codigo ?? 'ERROR',
      cuerpo?.error?.mensaje ?? 'No pudimos generar el Excel. Inténtalo de nuevo.',
    );
  }
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1] ??
    'inclusiones-emifast.xlsx';
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
  return nombre;
}

/** «2026-12-01» → «01/12». */
export function diaMes(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** Fecha y hora ISO → «14/12/2026» en Lima. */
export function fechaLima(iso: string): string {
  return new Date(iso).toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const numero = (n: number): string => n.toLocaleString('es-PE');
