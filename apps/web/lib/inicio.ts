/**
 * Cliente de Inicio del trabajador (HU-T02, #62): GET /me/inicio con los cursos obligatorios
 * pendientes (#154) y «Continúa donde lo dejaste» (#155).
 */
import type { MiMatricula } from './cursos';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface LeccionParaReanudar {
  id: string;
  titulo: string;
  tipo: string;
  modulo: { titulo: string; orden: number };
}

/** «Certificados por vencer» (#155; P-103 #201, punto 7; HU-T08 #70). */
export interface CertificadoPorVencer {
  id: string;
  codigo: string;
  curso: { id: string; titulo: string };
  vence_en: string;
  recertificacion_matricula_id: string | null;
}

export interface DatosInicio {
  pendientes: MiMatricula[];
  continuar: {
    matricula: MiMatricula;
    leccion: LeccionParaReanudar | null;
    actividad_en: string;
  } | null;
  certificados_por_vencer: CertificadoPorVencer[];
}

export async function datosInicio(): Promise<Respuesta<DatosInicio>> {
  const sesion = await tokenVigente();
  if (!sesion) {
    return {
      ok: false,
      estado: 401,
      error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
    };
  }
  return llamarApi<DatosInicio>('/me/inicio', { metodo: 'GET', token: sesion.token });
}
