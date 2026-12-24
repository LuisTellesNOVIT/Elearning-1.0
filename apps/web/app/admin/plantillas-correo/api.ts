/**
 * Cliente de «Plantillas de correo» (T-135 #562; RN-NOT-08, RN-NOT-09 y RN-NOT-10):
 * /plantillas-correo de 07-api-rest.md §12.
 */
import type { DisenoCorreo, RolCorreo } from '@novit/reglas';
import { enviarJson, ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export type Frecuencia = 'diaria' | 'semanal' | 'mensual';

/** Momento de envío (RN-NOT-09). */
export type Config =
  | { tipo: 'dias' | 'umbral'; valor: number; etiqueta?: string }
  | { tipo: 'frecuencia'; frecuencia: Frecuencia; dia?: number; hora: string };

export interface Plantilla {
  clave: string;
  rol: RolCorreo;
  nombre: string;
  cuando: string;
  diseno: DisenoCorreo;
  saludo: boolean;
  fija: boolean;
  nueva: boolean;
  nota: string | null;
  asunto: string;
  mensaje: string;
  boton: string | null;
  original: { asunto: string; mensaje: string; boton: string | null; config: Config | null };
  activa: boolean;
  config: Config | null;
  variables: string[];
  ejemplo: Record<string, string>;
  puede: { editar_texto: boolean; activar: boolean; configurar: boolean };
}

export interface ModoPruebas {
  activo: boolean;
  correo: string | null;
  se_puede_apagar: boolean;
}

export interface ListaPlantillas {
  modo_pruebas: ModoPruebas;
  plantillas: Plantilla[];
}

export interface CambiosPlantilla {
  asunto?: string;
  mensaje?: string;
  boton?: string;
  activa?: boolean;
  config?: Config;
}

export interface CambioHistorial {
  id: string;
  creado_en: string;
  accion: string;
  usuario: string | null;
  empresa: string | null;
  clave: string | null;
  nombre: string | null;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
}

const RUTA = '/plantillas-correo';
const de = (clave: string) => `${RUTA}/${encodeURIComponent(clave)}`;

export const listarPlantillas = () => pedir<ListaPlantillas>(RUTA);

export const guardarPlantilla = (clave: string, cambios: CambiosPlantilla) =>
  pedir<Plantilla>(de(clave), enviarJson('PATCH', cambios));

export const restablecerPlantilla = (clave: string) =>
  pedir<Plantilla>(`${de(clave)}/restablecer`, { method: 'POST' });

export const probarPlantilla = (clave: string) =>
  pedir<{ destino: string; mensaje: string }>(`${de(clave)}/prueba`, { method: 'POST' });

export const activarRol = (rol: RolCorreo, activa: boolean) =>
  pedir<ListaPlantillas>(RUTA, enviarJson('PATCH', { rol, activa }));

export const cambiarModoPruebas = (cambio: { activo: boolean; correo?: string }) =>
  pedir<ModoPruebas>(`${RUTA}/modo-pruebas`, enviarJson('PATCH', cambio));

export const historialPlantillas = () => pedir<{ datos: CambioHistorial[] }>(`${RUTA}/historial`);

/** Mensaje de la API, o el que corresponda si el error no es suyo. */
export const mensajeDeError = (e: unknown, otro: string): string =>
  e instanceof ErrorApi ? (e.campos[0]?.mensaje ?? e.message) : otro;
