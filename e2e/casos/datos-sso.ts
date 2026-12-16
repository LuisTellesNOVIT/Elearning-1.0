/**
 * Datos del SSO de la e2e (T-56 #375): el proveedor OIDC simulado (`oidc-simulado.ts`) hace de
 * Microsoft y de Google. `playwright.config.ts` lo levanta con estas credenciales de prueba y se las
 * pasa también a la API. No son secretos: solo valen contra el proveedor simulado.
 */
import { bd } from './datos.js';

export const URL_OIDC = process.env.E2E_URL_OIDC ?? 'http://127.0.0.1:4610';

export const CREDENCIALES_SSO_E2E = {
  SSO_MICROSOFT_CLIENT_ID: 'novit-e2e-microsoft',
  SSO_MICROSOFT_CLIENT_SECRET: 'clave-e2e-microsoft-solo-simulado',
  SSO_GOOGLE_CLIENT_ID: 'novit-e2e-google',
  SSO_GOOGLE_CLIENT_SECRET: 'clave-e2e-google-solo-simulado',
} as const;

export type ProveedorSso = 'microsoft' | 'google';

/** Conexión SSO activa de la empresa para el dominio (HU-A12, RN-SEG-10). */
export async function crearConexionSso(
  empresaId: string,
  proveedor: ProveedorSso,
  dominio: string,
): Promise<string> {
  const conexion = await bd().conexionSso.create({
    data: { empresa_id: empresaId, proveedor, dominio_permitido: dominio, activa: true },
  });
  return conexion.id;
}

/** Usuarios (de cualquier empresa) con ese correo: RN-SEG-10 no crea ninguno. */
export const usuariosConCorreo = (email: string): Promise<number> =>
  bd().usuario.count({ where: { email: email.toLowerCase() } });
