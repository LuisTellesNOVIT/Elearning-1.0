/**
 * Cliente de la personalización de la empresa (HU-A13, #83): GET y PATCH /empresas/{id} y la subida
 * del logo con POST /recursos/subidas (tipo logo) y POST /recursos/{id}/confirmar (P-117, #216).
 * Usa el `pedir` de la administración: `/v1` en el mismo dominio con el token de la sesión.
 */
import { LIMITES_LOGO, MENSAJES_LOGO, MIMES_LOGO } from '@novit/reglas';
import { enviarJson, ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export interface EmpresaConfiguracion {
  id: string;
  razon_social: string;
  nombre_portal: string | null;
  nombre_visible: string;
  /** URL firmada de 15 minutos. */
  logo_url: string | null;
  nota_minima: number;
  vigencia_certificado_meses: number;
  alerta_vencimiento_dias: number;
}

export interface CambiosEmpresa {
  nota_minima?: number;
  vigencia_certificado_meses?: number;
  alerta_vencimiento_dias?: number;
  nombre_portal?: string | null;
  logo_recurso_id?: string | null;
}

interface Subida {
  recurso: { id: string };
  subida: {
    metodo: 'PUT' | 'vercel-blob';
    url: string | null;
    encabezados: Record<string, string>;
    token: string | null;
    clave: string;
  };
}

export const leerEmpresa = (id: string) =>
  pedir<EmpresaConfiguracion>(`/empresas/${encodeURIComponent(id)}`);

export const guardarEmpresa = (id: string, cambios: CambiosEmpresa) =>
  pedir<EmpresaConfiguracion>(`/empresas/${encodeURIComponent(id)}`, enviarJson('PATCH', cambios));

/** Revisión rápida en el navegador; la API vuelve a revisar el tipo real y las dimensiones. */
export function revisarLogo(archivo: File): string | null {
  if (!(MIMES_LOGO as readonly string[]).includes(archivo.type)) return MENSAJES_LOGO.formato;
  if (archivo.size > LIMITES_LOGO.bytes) return MENSAJES_LOGO.tamano;
  return null;
}

/** Sube el logo directo al almacenamiento y lo confirma. Devuelve el id del recurso. */
export async function subirLogo(archivo: File): Promise<string> {
  const { recurso, subida } = await pedir<Subida>(
    '/recursos/subidas',
    enviarJson('POST', {
      tipo: 'logo',
      nombre: archivo.name,
      mime: archivo.type,
      bytes: archivo.size,
    }),
  );
  try {
    if (subida.metodo === 'vercel-blob') {
      const { put } = await import('@vercel/blob/client');
      await put(subida.clave, archivo, {
        access: 'private',
        token: subida.token ?? '',
        contentType: archivo.type,
      });
    } else {
      const r = await fetch(subida.url ?? '', {
        method: 'PUT',
        headers: subida.encabezados,
        body: archivo,
      });
      if (!r.ok)
        throw new ErrorApi(r.status, 'ERROR', 'No se pudo subir el logo. Inténtalo de nuevo.');
    }
  } catch (e) {
    if (e instanceof ErrorApi) throw e;
    throw new ErrorApi(
      0,
      'SIN_CONEXION',
      'No se pudo subir el logo. Revisa tu conexión e inténtalo de nuevo.',
    );
  }
  await pedir(`/recursos/${recurso.id}/confirmar`, { method: 'POST' });
  return recurso.id;
}
