/**
 * Cliente del panel «Activación» de la empresa (HU-A14, #78; 07 §14): resumen, planilla,
 * solicitudes de acceso, modo charla, Kit de arranque y reporte de cumplimiento.
 */
import { cabeceraCompania } from '../../../lib/compania';
import { tokenVigente } from '../../../lib/sesion';
import { enviarJson, ErrorApi, pedir, type Sede } from '../usuarios/api';

export { ErrorApi };

export type EstadoTrabajador = 'sin_activar' | 'bloqueado' | 'charla' | 'en_curso' | 'aprobado';

export interface Resumen {
  empresa_id: string;
  empresa: string;
  poliza: string | null;
  enlace: string | null;
  activados: number;
  total: number;
  porcentaje: number;
  pendientes: number;
  sello: {
    estado: 'en_progreso' | 'otorgado' | 'perdido';
    otorgado_en: string | null;
    dias_bajo_umbral: number;
    faltan: number;
    texto: string;
  };
  embudo: {
    planilla: number;
    activados: number;
    curso_base_aprobado: number;
    certificados: number;
  };
  curso_base: string | null;
  curso_base_id: string | null;
  canales: { canal: string; etiqueta: string; cantidad: number }[];
  solicitudes_pendientes: number;
  recordatorio: string;
  solo_sedes: boolean;
}

export interface TrabajadorActivacion {
  usuario_id: string;
  nombre: string;
  tipo_documento: string;
  nro_documento: string;
  cargo: string | null;
  sede: string | null;
  estado: EstadoTrabajador;
  estado_etiqueta: string;
  canal: string | null;
  tiene_correo: boolean;
}

export interface ListaTrabajadores {
  datos: TrabajadorActivacion[];
  total: number;
  page: number;
  por_pagina: number;
  conteos: Record<EstadoTrabajador, number>;
}

export interface Solicitud {
  id: string;
  nombre: string;
  tipo_documento: string;
  nro_documento: string;
  cargo: string;
  sede: string;
  correo: string;
  estado: 'pendiente' | 'aprobada' | 'rechazada' | 'vencida';
  inclusion_sctr: string;
  creado_en: string;
  vence_en: string;
  motivo_rechazo: string | null;
  usuario_id: string | null;
  puede_reenviar: boolean;
}

export interface ListaSolicitudes {
  datos: Solicitud[];
  pendientes: number;
  puede_resolver: boolean;
}

export interface Kit {
  empresa: string;
  poliza: string | null;
  enlace: string;
  mensaje: string;
  qr_svg: string;
  trabajadores: number;
}

export interface Asistente {
  usuario_id: string;
  nombre: string;
  tipo_documento: string;
  nro_documento: string;
  cargo: string | null;
}

export interface Charla {
  id: string;
  curso_id: string;
  curso: string;
  sede_id: string | null;
  sede: string | null;
  fecha: string;
  duracion_min: number;
  horas: string;
  tipo: 'induccion' | 'capacitacion' | 'entrenamiento' | 'simulacro';
  tema: string;
  capacitador: string;
  responsable: string;
  estado: 'abierta' | 'cerrada' | 'anulada';
  lista_firmada: boolean;
  asistentes: Asistente[];
}

export interface CierreCharla {
  charla: Charla;
  porcentaje: number | null;
  sello: string | null;
  sello_otorgado_ahora: boolean;
}

export interface NuevaCharla {
  curso_id: string;
  sede_id?: string;
  fecha: string;
  duracion_min: number;
  tipo: Charla['tipo'];
  tema: string;
  capacitador: string;
}

const conEmpresa = (empresa: string | null, p = new URLSearchParams()) => {
  if (empresa) p.set('empresa_id', empresa);
  const q = p.toString();
  return q ? `?${q}` : '';
};

export const obtenerResumen = (empresa: string | null) =>
  pedir<Resumen>(`/activacion/resumen${conEmpresa(empresa)}`);

export function listarTrabajadores(
  empresa: string | null,
  f: { q: string; estado: string },
  page = 1,
) {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.estado !== 'todos') p.set('estado', f.estado);
  p.set('page', String(page));
  return pedir<ListaTrabajadores>(`/activacion/trabajadores${conEmpresa(empresa, p)}`);
}

export const desbloquear = (id: string) =>
  pedir<undefined>(`/activacion/trabajadores/${encodeURIComponent(id)}/desbloquear`, {
    method: 'POST',
  });

export const reenviarEnlace = (id: string) =>
  pedir<{ enlace: string; enviado_a: string | null }>(
    `/activacion/trabajadores/${encodeURIComponent(id)}/reenviar-enlace`,
    { method: 'POST' },
  );

export const listarSolicitudes = (empresa: string | null) =>
  pedir<ListaSolicitudes>(`/activacion/solicitudes${conEmpresa(empresa)}`);

export const aprobarSolicitud = (id: string) =>
  pedir<unknown>(`/activacion/solicitudes/${encodeURIComponent(id)}/aprobar`, { method: 'POST' });

export const rechazarSolicitud = (id: string, motivo: string) =>
  pedir<unknown>(
    `/activacion/solicitudes/${encodeURIComponent(id)}/rechazar`,
    enviarJson('POST', motivo.trim() ? { motivo: motivo.trim() } : {}),
  );

export const obtenerKit = (empresa: string | null) =>
  pedir<Kit>(`/activacion/kit${conEmpresa(empresa)}`);

/** Todas las charlas del alcance (abiertas, cerradas y anuladas), más recientes primero (P-119). */
export const listarCharlas = () => pedir<Charla[]>('/charlas');

export const crearCharla = (c: NuevaCharla) => pedir<Charla>('/charlas', enviarJson('POST', c));

/**
 * Sedes que el supervisor puede elegir para la charla (P-154 #316, RN-SEG-08): `GET /sedes` ya
 * devuelve solo las de sus roles de supervisor.
 */
export const listarSedesDeCharla = () => pedir<Pick<Sede, 'id' | 'nombre'>[]>('/sedes');

/** Tipos de documento de la planilla (05, `tipo_documento`; decisión #39). */
export type TipoDocumento = 'dni' | 'ce' | 'pasaporte';

export const agregarAsistente = (id: string, nro: string, tipo: TipoDocumento) =>
  pedir<Charla>(
    `/charlas/${encodeURIComponent(id)}/asistentes`,
    enviarJson('POST', { tipo_documento: tipo, nro_documento: nro.trim() }),
  );

export const quitarAsistente = (id: string, a: Asistente) =>
  pedir<undefined>(
    `/charlas/${encodeURIComponent(id)}/asistentes?${new URLSearchParams({
      tipo_documento: a.tipo_documento,
      nro_documento: a.nro_documento,
    })}`,
    { method: 'DELETE' },
  );

export const cerrarCharla = (id: string) =>
  pedir<CierreCharla>(`/charlas/${encodeURIComponent(id)}/cerrar`, { method: 'POST' });

/** 08 · charla: abierta → anulada (P-150 #303). */
export const anularCharla = (id: string) =>
  pedir<Charla>(`/charlas/${encodeURIComponent(id)}/anular`, { method: 'POST' });

export function subirListaFirmada(id: string, archivo: File) {
  const datos = new FormData();
  datos.set('archivo', archivo);
  return pedir<Charla>(`/charlas/${encodeURIComponent(id)}/lista-firmada`, {
    method: 'POST',
    body: datos,
  });
}

const EXTENSIONES: Readonly<Record<string, string | undefined>> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
};

/** Descarga un archivo de la API con la sesión. Devuelve el mensaje de error o null. */
export async function descargar(ruta: string, nombre: string): Promise<string | null> {
  const sesion = await tokenVigente();
  if (!sesion) return 'Debes iniciar sesión.';
  try {
    const r = await fetch(`/v1${ruta}`, {
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${sesion.token}`, ...cabeceraCompania() },
    });
    if (!r.ok) {
      const cuerpo = (await r.json().catch(() => null)) as { error?: { mensaje?: string } } | null;
      return cuerpo?.error?.mensaje ?? 'No pudimos descargar el archivo.';
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // La lista firmada puede ser PDF, JPG o PNG (P-119): sin extensión, se toma del tipo recibido.
    a.download = /\.\w+$/.test(nombre) ? nombre : `${nombre}${EXTENSIONES[blob.type] ?? ''}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    return null;
  } catch {
    return 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.';
  }
}

export const rutaReporte = (empresa: string | null, formato: 'pdf' | 'xlsx') =>
  `/reportes/cumplimiento-sunafil${conEmpresa(empresa, new URLSearchParams({ formato }))}`;

export const rutaKit = (empresa: string | null, formato: 'afiche' | 'qr') =>
  `/activacion/kit${conEmpresa(empresa, new URLSearchParams({ formato }))}`;
