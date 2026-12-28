import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  claveFlujoMensaje,
  dominioDeRemitente,
  enmascararCelular,
  enmascararDestinoCorreo,
  type EstadoIntegracion,
  estadoTrasPrueba,
  faltantesDns,
  FLUJOS_EMIFAST,
  MENSAJES_ACCESO,
  MENSAJES_INTEGRACION,
  mensajeCodigoIncorrecto,
  plantillaCorreo,
  secretoVigente,
  type TipoIntegracion,
  transicionIntegracionValida,
  VIGENCIA_SECRETO_ANTERIOR_MS,
} from '@novit/reglas';
import { igualesEnTiempoConstante } from '../acceso/criptografia.js';
import { DosPasosReciente } from '../acceso/dos-pasos-reciente.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, errorValidacion } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { VERIFICADOR_DNS, type VerificadorDns } from '../infraestructura/dns/verificador-dns.js';
import { SERVICIO_CORREO, type ServicioCorreo } from '../infraestructura/correo/servicio-correo.js';
import {
  ErrorProveedorWhatsapp,
  SERVICIO_WHATSAPP,
  type ServicioWhatsapp,
} from '../infraestructura/whatsapp/servicio-whatsapp.js';
import { NOMBRE_REMITENTE, PLANTILLAS_DE_SOLICITUD } from '../notificaciones/reglas-envio.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../notificaciones/notificaciones.service.js';
import { type AlcanceSolicitud, noEncontrado, sinPermiso } from '../seguridad/index.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../seguridad/cifrado-secretos.js';
import { MASCARA_SECRETO } from '../seguridad/secretos-visibles.js';
import { configCompleta, DEFINICIONES, validarCambiosConfig } from './definiciones.js';
import {
  type ResumenSincronizacion,
  type SincronizacionHistorial,
  SincronizacionEmifastService,
} from './emifast/sincronizacion-emifast.service.js';
import type {
  ActividadIntegracionDto,
  ActualizarIntegracionDto,
  CampoIntegracionDto,
  FlujoIntegracionDto,
  IndicadorIntegracionDto,
  IntegracionDto,
  ResultadoPruebaDto,
  ResultadoRotarDto,
  RevelarSecretoDto,
  RotarSecretoDto,
  SecretoReveladoDto,
  VerificacionIntegracionDto,
} from './integraciones.dto.js';
import {
  CAMPOS_SECRETOS,
  guardarSecretos,
  leerSecretos,
  type SecretosIntegracion,
} from './secretos-integracion.js';

/** Mensaje de los envíos en cola que se cancelan al desactivar (RN-INT-04, P-104 #202). */
export const ERROR_INTEGRACION_DESACTIVADA = 'La integración está desactivada.';

const DIA_MS = 24 * 60 * 60 * 1000;

/** Personas de una compañía y las de NOVIT, que no son de ninguna (T-173 #626). */
const usuariosDe = (marca: string) => [
  { aseguradora_id: marca },
  { empresa: { aseguradora_id: marca } },
  { aseguradora_id: null, empresa_id: null },
];

/** El correo y WhatsApp son comunes, pero sus mensajes se cuentan y se ven por compañía. */
const enviosDe = (marca: string | undefined) =>
  marca === undefined
    ? {}
    : {
        OR: [
          { empresa: { aseguradora_id: marca } },
          { empresa_id: null, usuario: { OR: usuariosDe(marca) } },
        ],
      };

const CAMPOS_FILA = {
  id: true,
  tipo: true,
  aseguradora_id: true,
  activa: true,
  config: true,
  secretos_cifrados: true,
  estado: true,
  ultima_prueba_en: true,
  ultima_prueba_ok: true,
  aseguradora: { select: { nombre_portal: true } },
} as const;

interface Fila {
  id: string;
  tipo: TipoIntegracion;
  aseguradora_id: string | null;
  activa: boolean;
  config: unknown;
  secretos_cifrados: Uint8Array;
  estado: EstadoIntegracion;
  ultima_prueba_en: Date | null;
  ultima_prueba_ok: boolean | null;
  aseguradora: { nombre_portal: string } | null;
}

interface ResultadoProbe {
  ok: boolean;
  mensaje: string;
  /** Datos no secretos que la prueba deja en config (verificación DNS, número verificado). */
  config: Record<string, unknown>;
  /** RN-INT-05: el correo no se activa sin SPF, DKIM y DMARC. */
  dnsIncompleto?: boolean;
}

/** Títulos de los mensajes del catálogo (plantilla_mensaje.clave). */
const TITULOS_MENSAJES: Record<string, string> = {
  invitacion: 'Invitación a la plataforma',
  codigo_2fa: 'Código de verificación',
  recuperacion_password: 'Recuperación de contraseña',
  certificado_por_vencer: 'Certificado por vencer',
  certificados_por_vencer_resumen: 'Resumen de vencimientos al admin',
  certificado_reenvio: 'Reenvío de certificado',
  exportacion_lista: 'Exportación lista para descargar',
  reporte_programado: 'Reporte programado',
  // HU-T14 (#77): activación por DNI. Ninguno sale por WhatsApp (RN-ACT-06).
  activacion_codigo: 'Código de activación',
  pin_recuperacion: 'Recuperación de PIN',
  solicitud_codigo: 'Verificación del correo de la solicitud de acceso',
  solicitud_reenvio_enlace: 'Reenvío del enlace para crear el PIN',
  activacion_alerta_identidad: 'Alerta de activación al admin',
  activacion_correo_limite: 'Correo usado en 2 cuentas, aviso al admin',
  solicitud_recibida: 'Solicitud de acceso al admin',
};

const TOKEN_QUIENES: FlujoIntegracionDto[] = [
  {
    clave: 'token.superadmin',
    titulo: 'Superadmin NOVIT',
    detalle: 'Obligatorio · app autenticadora',
    activo: true,
    editable: false,
  },
  {
    clave: 'token.administradores',
    titulo: 'Admin de aseguradora y admin de empresa',
    detalle: 'Obligatorio · código por correo',
    activo: true,
    editable: false,
  },
  {
    clave: 'token.supervisor',
    titulo: 'Supervisor',
    detalle: 'Obligatorio · código por correo',
    activo: true,
    editable: false,
  },
  {
    clave: 'token.trabajador',
    titulo: 'Trabajador',
    detalle: 'Sin 2FA mientras la empresa no pueda activarlo (decisión #130)',
    activo: false,
    editable: false,
  },
];

const ETIQUETA_ESTADO_ENVIO: Record<string, string> = {
  en_cola: 'En cola',
  enviado: 'Enviado',
  entregado: 'Entregado',
  leido: 'Leído',
  rebotado: 'Rebote',
  fallido: 'Falló',
  cancelado: 'Cancelado',
};

const MENSAJE_ACCION: Record<string, string> = {
  'integracion.editar': 'Configuración guardada',
  'integracion.activar': 'Integración activada',
  'integracion.desactivar': 'Integración desactivada',
  'integracion.probar': 'Prueba de conexión',
  'integracion.rotar_secreto': 'Clave rotada',
  'integracion.revelar_secreto': 'Clave mostrada',
  'integracion.plantilla_sin_aprobar': 'Plantilla sin aprobar en Meta: el aviso salió por correo',
  // RN-INT-16 (HU-S03 #92, P-138 #259): «Leads → cotización SCTR».
  'integracion.cotizacion_pendiente':
    'Cotización pendiente: la API de Emifast aún no está conectada.',
  'integracion.cotizacion_sin_ruc': 'Lead sin RUC: no se envía a cotizar.',
  'integracion.cotizacion_ya_cliente': 'El lead ya es cliente: no se envía a cotizar.',
};

function porcentaje(parte: number, total: number): string {
  return total === 0 ? '—' : `${Math.round((parte / total) * 1000) / 10} %`;
}

const NUMERO = new Intl.NumberFormat('es-PE');

function textoConfig(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  return typeof valor === 'string' ? valor : JSON.stringify(valor);
}

/** Texto de un valor de `integracion.config`; si no es texto, el valor por defecto. */
function textoDe(valor: unknown, defecto = ''): string {
  return typeof valor === 'string' ? valor : defecto;
}

/** JSON de `integracion.config` para Prisma (el cliente no exporta sus tipos de JSON). */
function json(valor: Record<string, unknown>): never {
  return valor as never;
}

/**
 * Integraciones de la plataforma (HU-S04, #75; DF §6.4): correo, WhatsApp, Emifast y token de
 * seguridad. Solo el superadmin (integracion.gestionar, RN-INT-01); cada cambio queda auditado con
 * el antes y el después (RN-SEG-12). Las claves van cifradas (RN-INT-02) y se muestran
 * enmascaradas (RN-SEG-11). Las pruebas de conexión hacen una llamada real al proveedor
 * (RN-INT-03), fuera de las transacciones.
 */
@Injectable()
export class IntegracionesService {
  private readonly logger = new Logger(IntegracionesService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CIFRADO_SECRETOS) private readonly cifrado: CifradoSecretos | null,
    @Inject(SERVICIO_CORREO) private readonly correo: ServicioCorreo,
    @Inject(SERVICIO_WHATSAPP) private readonly whatsapp: ServicioWhatsapp,
    @Inject(VERIFICADOR_DNS) private readonly dns: VerificadorDns,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
    private readonly dosPasos: DosPasosReciente,
    private readonly emifast: SincronizacionEmifastService,
  ) {}

  // ── Lectura ─────────────────────────────────────────────────────────────────

  /** GET /integraciones: estado de correo, WhatsApp, Emifast y token de seguridad. */
  async listar(alcance: AlcanceSolicitud): Promise<IntegracionDto[]> {
    const ahora = this.reloj.ahora();
    return this.bd.conAlcance(alcance, async (tx) => {
      // Orden estable: por tipo y, dentro de Emifast, de la aseguradora más antigua a la más nueva.
      const filas = (await tx.integracion.findMany({
        // T-173 (#626): correo, WhatsApp y el token son de la plataforma; Emifast, de una compañía.
        ...(alcance.marca === undefined
          ? {}
          : { where: { OR: [{ aseguradora_id: null }, { aseguradora_id: alcance.marca.id }] } }),
        select: CAMPOS_FILA,
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      })) as Fila[];
      const orden: TipoIntegracion[] = ['correo', 'whatsapp', 'emifast', 'token_2fa'];
      filas.sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo));
      const salida: IntegracionDto[] = [];
      for (const f of filas) salida.push(await this.aDto(tx, f, ahora, alcance.marca?.id));
      return salida;
    });
  }

  private async fila(
    tx: TransaccionPrisma,
    tipo: TipoIntegracion,
    aseguradoraId: string | undefined,
  ): Promise<Fila> {
    const filas = (await tx.integracion.findMany({
      where: {
        tipo,
        ...(tipo === 'emifast'
          ? aseguradoraId !== undefined
            ? { aseguradora_id: aseguradoraId }
            : {}
          : { aseguradora_id: null }),
      },
      select: CAMPOS_FILA,
      take: 2,
    })) as Fila[];
    if (filas.length === 0) throw noEncontrado();
    if (filas.length > 1) {
      throw errorValidacion([
        { campo: 'aseguradora_id', codigo: 'RN-INT-01', mensaje: 'Elige la aseguradora.' },
      ]);
    }
    return filas[0] as Fila;
  }

  private secretos(f: { id: string; secretos_cifrados: Uint8Array }): SecretosIntegracion {
    try {
      return leerSecretos(this.cifrado, f.id, f.secretos_cifrados);
    } catch {
      // Sin clave de cifrado o con otra clave: las claves no se pueden usar ni mostrar.
      this.logger.warn(`No se pudieron leer las claves de la integración ${f.id}.`);
      return { valores: {}, anteriores: {} };
    }
  }

  private async aDto(
    tx: TransaccionPrisma,
    f: Fila,
    ahora: Date,
    marca: string | undefined,
  ): Promise<IntegracionDto> {
    const definicion = DEFINICIONES[f.tipo];
    const config = configCompleta(f.tipo, f.config);
    const secretos = this.secretos(f);
    const campos: CampoIntegracionDto[] = [
      ...definicion.campos.map((c) => ({
        clave: c.clave,
        etiqueta: c.etiqueta,
        valor: textoConfig(config[c.clave]),
        editable: c.editable,
        tipo: c.tipo,
        secreto: false,
        ...(c.ayuda !== undefined ? { ayuda: c.ayuda } : {}),
      })),
      ...CAMPOS_SECRETOS[f.tipo].map((s) => ({
        clave: s.campo,
        etiqueta: s.etiqueta,
        valor: secretos.valores[s.campo] ? MASCARA_SECRETO : null,
        editable: false,
        tipo: 'texto',
        secreto: true,
        origen: s.origen,
      })),
    ];
    const nombre =
      f.tipo === 'emifast' && f.aseguradora !== null
        ? `${definicion.nombre} · ${f.aseguradora.nombre_portal}`
        : definicion.nombre;
    return {
      id: f.id,
      tipo: f.tipo,
      nombre,
      proveedor: this.proveedor(f.tipo, config),
      descripcion: definicion.descripcion,
      aseguradora_id: f.aseguradora_id,
      activa: f.activa,
      estado: f.estado,
      interruptor: f.tipo !== 'token_2fa',
      ultima_prueba_en: f.ultima_prueba_en?.toISOString() ?? null,
      ultima_prueba_ok: f.ultima_prueba_ok,
      campos,
      verificaciones: this.verificaciones(f.tipo, config, f.ultima_prueba_ok),
      titulo_flujos: definicion.tituloFlujos,
      flujos: await this.flujos(tx, f),
      indicadores: await this.indicadores(tx, f, config, ahora, marca),
      actividad: await this.actividad(tx, f, marca),
      puede_probar: f.tipo !== 'token_2fa',
      // HU-E01 (#76): «Sincronizar ahora» con la integración activa (RN-INT-14).
      puede_sincronizar: f.tipo === 'emifast' && f.activa,
      aviso: null,
    };
  }

  private proveedor(tipo: TipoIntegracion, config: Record<string, unknown>): string {
    switch (tipo) {
      case 'correo': {
        const p =
          this.configuracion.CORREO_DRIVER === 'resend' ? 'Resend' : 'Correo local (sin envío)';
        const dominio = dominioDeRemitente(textoDe(config.remitente_administrador, ''));
        return dominio === null ? p : `${p} · dominio ${dominio}`;
      }
      case 'whatsapp': {
        const numero = textoConfig(config.numero);
        return numero === null ? this.whatsapp.proveedor : `${this.whatsapp.proveedor} · ${numero}`;
      }
      case 'emifast':
        return 'Plataforma SCTR · API de entrada';
      case 'token_2fa':
        return 'Verificación en dos pasos (2FA)';
    }
  }

  private verificaciones(
    tipo: TipoIntegracion,
    config: Record<string, unknown>,
    ultimaPrueba?: boolean | null,
  ): VerificacionIntegracionDto[] {
    if (tipo === 'correo') {
      const dns = config.verificacion_dns as
        { spf?: boolean; dkim?: boolean; dmarc?: boolean }[] | undefined;
      const todos = (k: 'spf' | 'dkim' | 'dmarc') =>
        Array.isArray(dns) && dns.length > 0 ? dns.every((d) => d[k] === true) : null;
      return [
        { etiqueta: 'SPF', ok: todos('spf') },
        { etiqueta: 'DKIM', ok: todos('dkim') },
        { etiqueta: 'DMARC', ok: todos('dmarc') },
      ];
    }
    if (tipo === 'whatsapp') {
      const v = config.numero_verificado;
      return [{ etiqueta: 'Número verificado en Meta', ok: typeof v === 'boolean' ? v : null }];
    }
    if (tipo === 'token_2fa') {
      return [
        { etiqueta: 'Correo', ok: true },
        { etiqueta: 'App autenticadora', ok: true },
        { etiqueta: 'WhatsApp (desde HU-T12)', ok: false },
      ];
    }
    // RN-INT-13 (P-121 #220): sin webhook_url los retornos quedan pendientes.
    const conRetorno = typeof config.webhook_url === 'string' && config.webhook_url !== '';
    return [
      { etiqueta: 'Credenciales de Emifast', ok: ultimaPrueba ?? null },
      { etiqueta: conRetorno ? 'URL de retorno' : 'Sin URL de retorno', ok: conRetorno },
    ];
  }

  private async valoresFlujos(tx: TransaccionPrisma, integracionId: string) {
    const filas = await tx.integracionFlujo.findMany({
      where: { integracion_id: integracionId },
      select: { clave: true, activo: true },
      orderBy: { creado_en: 'asc' },
    });
    return new Map(filas.map((f) => [f.clave, f.activo]));
  }

  private async flujos(tx: TransaccionPrisma, f: Fila): Promise<FlujoIntegracionDto[]> {
    if (f.tipo === 'token_2fa') return TOKEN_QUIENES;
    const valores = await this.valoresFlujos(tx, f.id);
    if (f.tipo === 'emifast') {
      return FLUJOS_EMIFAST.map((d) => ({
        clave: d.clave,
        titulo: d.titulo,
        detalle: d.detalle,
        activo: valores.get(d.clave) ?? d.defecto,
        editable: true,
      }));
    }
    const plantillas = await tx.plantillaMensaje.findMany({
      where: { canal: f.tipo === 'correo' ? 'correo' : 'whatsapp' },
      select: { clave: true, activa: true, meta_template: true },
      orderBy: { clave: 'asc' },
    });
    return plantillas.map((p) => {
      const base = p.clave;
      const clave = claveFlujoMensaje(f.tipo === 'correo' ? 'correo' : 'whatsapp', p.clave);
      const titulo = TITULOS_MENSAJES[base] ?? plantillaCorreo(base)?.nombre ?? base;
      if (f.tipo === 'correo') {
        const solicitud = PLANTILLAS_DE_SOLICITUD.has(p.clave);
        // RN-NOT-08: los 12 correos fijos no se desactivan tampoco desde aquí.
        const fija = plantillaCorreo(p.clave)?.fija === true;
        return {
          clave,
          titulo,
          detalle: solicitud
            ? 'Lo pide la propia persona: siempre activo'
            : fija
              ? 'De seguridad y acceso: siempre activo'
              : 'Aviso de la plataforma (de 07:00 a 21:00)',
          activo: solicitud || fija ? true : (valores.get(clave) ?? true),
          editable: !solicitud && !fija,
        };
      }
      const aprobada = p.activa && p.meta_template !== null;
      return {
        clave,
        titulo,
        detalle: aprobada
          ? `Aprobada en Meta: ${p.meta_template}`
          : 'Sin aprobar en Meta: el aviso sale por correo',
        activo: valores.get(clave) ?? true,
        editable: true,
      };
    });
  }

  private async indicadores(
    tx: TransaccionPrisma,
    f: Fila,
    config: Record<string, unknown>,
    ahora: Date,
    marca: string | undefined,
  ): Promise<IndicadorIntegracionDto[]> {
    const desde = new Date(ahora.getTime() - 30 * DIA_MS);
    if (f.tipo === 'correo' || f.tipo === 'whatsapp') {
      const grupos = await tx.envioMensaje.groupBy({
        by: ['estado'],
        where: { canal: f.tipo, creado_en: { gte: desde }, ...enviosDe(marca) },
        _count: { _all: true },
      });
      const n = (e: string) => grupos.find((g) => g.estado === e)?._count._all ?? 0;
      const salieron = n('enviado') + n('entregado') + n('leido') + n('rebotado');
      if (f.tipo === 'correo') {
        return [
          { titulo: 'Enviados (30 días)', valor: NUMERO.format(salieron) },
          { titulo: 'Entregados', valor: porcentaje(n('entregado') + n('leido'), salieron) },
          { titulo: 'Rebotes', valor: porcentaje(n('rebotado'), salieron) },
          { titulo: 'Fallidos (30 días)', valor: NUMERO.format(n('fallido')) },
        ];
      }
      const aceptaron = await tx.usuario.count({
        where: { acepta_whatsapp: true, eliminado_en: null, estado: 'activo' },
      });
      return [
        { titulo: 'Enviados (30 días)', valor: NUMERO.format(salieron) },
        { titulo: 'Entregados', valor: porcentaje(n('entregado') + n('leido'), salieron) },
        { titulo: 'Leídos', valor: porcentaje(n('leido'), salieron) },
        { titulo: 'Aceptaron recibir', valor: `${NUMERO.format(aceptaron)} trab.` },
      ];
    }
    if (f.tipo === 'token_2fa') {
      const codigos = await tx.envioMensaje.count({
        where: {
          plantilla: { clave: 'codigo_2fa' },
          creado_en: { gte: desde },
          ...enviosDe(marca),
        },
      });
      const bloqueos = await tx.codigoVerificacion.count({
        where: {
          intentos: { gte: 3 },
          creado_en: { gte: desde },
          ...(marca === undefined ? {} : { usuario: { OR: usuariosDe(marca) } }),
        },
      });
      return [
        { titulo: 'Códigos enviados (30 días)', valor: NUMERO.format(codigos) },
        { titulo: 'Bloqueos (30 días)', valor: NUMERO.format(bloqueos) },
        { titulo: 'Vigencia del código', valor: `${String(config.vigencia_min)} min` },
        { titulo: 'Largo del código', valor: `${String(config.digitos)} dígitos` },
      ];
    }
    // HU-E01 (#76): Emifast de la aseguradora de la fila.
    const empresas = {
      origen: 'emifast' as const,
      aseguradora_id: f.aseguradora_id ?? '',
      eliminado_en: null,
    };
    const [conEmifast, trabajadores, enviados, ultima] = await Promise.all([
      tx.empresa.count({ where: empresas }),
      tx.usuario.count({
        where: {
          origen: 'emifast',
          eliminado_en: null,
          estado: { not: 'inactivo' },
          empresa: empresas,
        },
      }),
      tx.certificado.count({ where: { emifast_enviado_en: { gte: desde }, empresa: empresas } }),
      tx.sincronizacionEmifast.findFirst({
        where: { integracion_id: f.id, origen: { in: ['programada', 'manual'] } },
        orderBy: { inicio: 'desc' },
        select: { inicio: true },
      }),
    ]);
    return [
      { titulo: 'Empresas sincronizadas', valor: NUMERO.format(conEmifast) },
      { titulo: 'Trabajadores', valor: NUMERO.format(trabajadores) },
      { titulo: 'Certificados enviados (30 días)', valor: NUMERO.format(enviados) },
      {
        titulo: 'Última sincronización',
        valor:
          ultima === null
            ? '—'
            : ultima.inicio.toLocaleString('es-PE', {
                timeZone: 'America/Lima',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }),
      },
    ];
  }

  private async actividad(
    tx: TransaccionPrisma,
    f: Fila,
    marca: string | undefined,
  ): Promise<ActividadIntegracionDto[]> {
    const auditoria = await tx.registroAuditoria.findMany({
      where: { entidad: 'integracion', entidad_id: f.id },
      orderBy: { creado_en: 'desc' },
      take: 10,
      select: {
        accion: true,
        creado_en: true,
        despues: true,
        usuario: { select: { nombres: true, apellido_paterno: true } },
      },
    });
    const eventos: (ActividadIntegracionDto & { instante: number })[] = auditoria.map((a) => {
      const despues = (a.despues ?? {}) as Record<string, unknown>;
      const quien = a.usuario ? ` · ${a.usuario.nombres} ${a.usuario.apellido_paterno}` : '';
      let mensaje = MENSAJE_ACCION[a.accion] ?? a.accion;
      if (a.accion === 'integracion.probar') {
        mensaje =
          despues.ok === true ? 'Prueba de conexión correcta' : 'La prueba de conexión falló';
      }
      if (typeof despues.campo === 'string') {
        const etiqueta = CAMPOS_SECRETOS[f.tipo].find((c) => c.campo === despues.campo)?.etiqueta;
        mensaje = `${mensaje}: ${etiqueta ?? despues.campo}`;
      }
      if (typeof despues.plantilla === 'string') mensaje = `${mensaje} (${despues.plantilla})`;
      if (a.accion.startsWith('integracion.cotizacion_') && typeof despues.empresa === 'string') {
        mensaje = `${mensaje} (${despues.empresa})`;
      }
      if (typeof despues.cancelados === 'number' && despues.cancelados > 0) {
        mensaje = `${mensaje}: ${despues.cancelados} mensajes en cola cancelados`;
      }
      const alerta =
        a.accion === 'integracion.plantilla_sin_aprobar' ||
        (a.accion === 'integracion.probar' && despues.ok !== true);
      return {
        fecha: a.creado_en.toISOString(),
        instante: a.creado_en.getTime(),
        tono: alerta ? 'alerta' : 'ok',
        mensaje: `${mensaje}${quien}`,
      };
    });
    if (f.tipo === 'correo' || f.tipo === 'whatsapp') {
      // Bitácora de envíos (CP-INT-07): estado de cada envío reciente, con el destino enmascarado.
      const envios = await tx.envioMensaje.findMany({
        where: { canal: f.tipo, ...enviosDe(marca) },
        orderBy: { actualizado_en: 'desc' },
        take: 10,
        select: {
          estado: true,
          destino: true,
          actualizado_en: true,
          plantilla: { select: { clave: true } },
        },
      });
      for (const e of envios) {
        const destino =
          f.tipo === 'correo' ? enmascararDestinoCorreo(e.destino) : enmascararCelular(e.destino);
        eventos.push({
          fecha: e.actualizado_en.toISOString(),
          instante: e.actualizado_en.getTime(),
          tono: ['fallido', 'rebotado', 'cancelado'].includes(e.estado) ? 'alerta' : 'ok',
          mensaje: `${ETIQUETA_ESTADO_ENVIO[e.estado] ?? e.estado}: ${e.plantilla.clave} → ${destino}`,
        });
      }
    }
    return eventos
      .sort((a, b) => b.instante - a.instante)
      .slice(0, 12)
      .map(({ fecha, tono, mensaje }) => ({ fecha, tono, mensaje }));
  }

  // ── PATCH /integraciones/{tipo} ────────────────────────────────────────────

  async actualizar(
    alcance: AlcanceSolicitud,
    tipo: TipoIntegracion,
    aseguradoraId: string | undefined,
    dto: ActualizarIntegracionDto,
    ip: string | undefined,
  ): Promise<IntegracionDto> {
    const ahora = this.reloj.ahora();
    const antes = await this.bd.conAlcance(alcance, (tx) => this.fila(tx, tipo, aseguradoraId));

    // Validación completa antes de escribir: un valor fuera de rango no cambia nada (CP-INT-08).
    let cambiosConfig: Record<string, unknown> = {};
    if (dto.config !== undefined) {
      const v = validarCambiosConfig(tipo, dto.config);
      if (!v.ok) throw errorValidacion(v.errores);
      cambiosConfig = v.valores;
    }
    const flujosValidos = await this.bd.conAlcance(alcance, async (tx) =>
      (await this.flujos(tx, antes)).filter((x) => x.editable).map((x) => x.clave),
    );
    for (const c of dto.flujos ?? []) {
      if (!flujosValidos.includes(c.clave)) {
        throw errorValidacion([
          { campo: 'flujos', codigo: 'RN-INT-01', mensaje: 'Ese flujo no existe o no se edita.' },
        ]);
      }
    }

    const configAntes = configCompleta(tipo, antes.config);
    const configNueva: Record<string, unknown> = { ...configAntes, ...cambiosConfig };

    // Interruptor (08 · Integración).
    let estadoNuevo: EstadoIntegracion = antes.estado;
    let activaNueva = antes.activa;
    let prueba: ResultadoProbe | null = null;
    if (dto.activa !== undefined && dto.activa !== antes.activa) {
      if (tipo === 'token_2fa') throw conflicto(MENSAJES_INTEGRACION.tokenSinInterruptor);
      if (dto.activa) {
        this.exigirTransicion(antes.estado, 'conectada');
        // RN-INT-03 y RN-INT-05: se activa solo con la prueba correcta.
        prueba = await this.probarConexion(
          tipo,
          configNueva,
          this.secretos(antes).valores,
          alcance,
        );
        if (!prueba.ok) {
          await this.registrarPrueba(alcance, antes, prueba, ahora, ip);
          throw new ErrorApi('VALIDACION', prueba.mensaje, HttpStatus.UNPROCESSABLE_ENTITY, [
            {
              campo: 'activa',
              codigo: prueba.dnsIncompleto ? 'RN-INT-05' : 'RN-INT-03',
              mensaje: prueba.mensaje,
            },
          ]);
        }
        estadoNuevo = 'conectada';
        activaNueva = true;
      } else {
        this.exigirTransicion(antes.estado, 'desactivada');
        estadoNuevo = 'desactivada';
        activaNueva = false;
      }
    }

    await this.bd.conAlcance(alcance, async (tx) => {
      await tx.$queryRaw`SELECT id FROM integracion WHERE id = ${antes.id}::uuid FOR UPDATE`;
      const actual = (await tx.integracion.findUnique({
        where: { id: antes.id },
        select: CAMPOS_FILA,
      })) as Fila | null;
      if (actual === null) throw noEncontrado();
      if (actual.estado !== antes.estado || actual.activa !== antes.activa) {
        throw conflicto('La integración cambió mientras la editabas. Vuelve a intentarlo.');
      }
      const flujosAntes = await this.valoresFlujos(tx, antes.id);
      const cambiosFlujos: Record<string, boolean> = {};
      for (const c of dto.flujos ?? []) {
        const existente = await tx.integracionFlujo.findFirst({
          where: { integracion_id: antes.id, clave: c.clave },
          select: { id: true, activo: true },
        });
        if (existente === null) {
          await tx.integracionFlujo.create({
            data: { integracion_id: antes.id, clave: c.clave, activo: c.activo },
          });
        } else if (existente.activo !== c.activo) {
          await tx.integracionFlujo.update({
            where: { id: existente.id },
            data: { activo: c.activo },
          });
        }
        if (flujosAntes.get(c.clave) !== c.activo) cambiosFlujos[c.clave] = c.activo;
      }
      const configCambiada = Object.keys(cambiosConfig).some(
        (k) => JSON.stringify(configAntes[k]) !== JSON.stringify(cambiosConfig[k]),
      );
      await tx.integracion.update({
        where: { id: antes.id },
        data: {
          // Sobre lo guardado ahora: el modo de pruebas del correo (RN-NOT-10) pudo cambiar mientras
          // tanto y no debe volver al valor anterior.
          config: json({
            ...configCompleta(tipo, actual.config),
            ...cambiosConfig,
            ...prueba?.config,
          }),
          activa: activaNueva,
          estado: estadoNuevo,
          ...(prueba !== null ? { ultima_prueba_en: ahora, ultima_prueba_ok: true } : {}),
        },
      });
      if (configCambiada || Object.keys(cambiosFlujos).length > 0) {
        const antesFlujos = Object.fromEntries(
          Object.keys(cambiosFlujos).map((k) => [k, flujosAntes.get(k) ?? null]),
        );
        await this.auditar(tx, alcance, antes, 'integracion.editar', ip, {
          antes: {
            ...Object.fromEntries(
              Object.keys(cambiosConfig).map((k) => [k, configAntes[k] ?? null]),
            ),
            ...(Object.keys(cambiosFlujos).length > 0 ? { flujos: antesFlujos } : {}),
          },
          despues: {
            ...cambiosConfig,
            ...(Object.keys(cambiosFlujos).length > 0 ? { flujos: cambiosFlujos } : {}),
          },
        });
      }
      if (activaNueva !== antes.activa) {
        const cancelados = activaNueva ? 0 : await this.cancelarEnCola(tx, tipo);
        await this.auditar(
          tx,
          alcance,
          antes,
          activaNueva ? 'integracion.activar' : 'integracion.desactivar',
          ip,
          {
            antes: { activa: antes.activa, estado: antes.estado },
            despues: {
              activa: activaNueva,
              estado: estadoNuevo,
              ...(activaNueva ? {} : { cancelados }),
            },
          },
        );
      }
    });
    return this.unaDto(alcance, tipo, aseguradoraId);
  }

  private exigirTransicion(de: EstadoIntegracion, a: EstadoIntegracion): void {
    if (!transicionIntegracionValida(de, a)) {
      throw new ErrorApi(
        'TRANSICION_INVALIDA',
        `La integración no puede pasar de ${de} a ${a}.`,
        HttpStatus.CONFLICT,
      );
    }
  }

  /**
   * RN-INT-04 (P-104 #202): al desactivar, los mensajes en cola de ese canal quedan `cancelado` y
   * no se reintentan. En el correo no se cancelan los códigos y enlaces que pide la propia persona:
   * siguen saliendo para que nadie pierda el acceso (P-130 #239).
   */
  private async cancelarEnCola(tx: TransaccionPrisma, tipo: TipoIntegracion): Promise<number> {
    if (tipo !== 'correo' && tipo !== 'whatsapp') return 0;
    const r = await tx.envioMensaje.updateMany({
      where: {
        canal: tipo,
        estado: 'en_cola',
        ...(tipo === 'correo'
          ? { plantilla: { clave: { notIn: [...PLANTILLAS_DE_SOLICITUD] } } }
          : {}),
      },
      data: { estado: 'cancelado', error: ERROR_INTEGRACION_DESACTIVADA },
    });
    return r.count;
  }

  private async unaDto(
    alcance: AlcanceSolicitud,
    tipo: TipoIntegracion,
    aseguradoraId: string | undefined,
  ): Promise<IntegracionDto> {
    const ahora = this.reloj.ahora();
    return this.bd.conAlcance(alcance, async (tx) =>
      this.aDto(tx, await this.fila(tx, tipo, aseguradoraId), ahora, alcance.marca?.id),
    );
  }

  private async auditar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    f: Fila,
    accion: string,
    ip: string | undefined,
    datos: { antes?: Record<string, unknown>; despues?: Record<string, unknown> },
  ): Promise<void> {
    await registrarAuditoria(tx, {
      usuario_id: alcance.usuario_id,
      empresa_id: null,
      accion,
      entidad: 'integracion',
      entidad_id: f.id,
      antes: { tipo: f.tipo, ...(datos.antes ?? {}) },
      despues: { tipo: f.tipo, ...(datos.despues ?? {}) },
      ip: ip ?? null,
    });
  }

  // ── POST /integraciones/{tipo}/probar (RN-INT-03) ──────────────────────────

  async probar(
    alcance: AlcanceSolicitud,
    tipo: TipoIntegracion,
    aseguradoraId: string | undefined,
    ip: string | undefined,
  ): Promise<ResultadoPruebaDto> {
    if (tipo === 'token_2fa') throw conflicto(MENSAJES_INTEGRACION.tokenSinPrueba);
    const ahora = this.reloj.ahora();
    const f = await this.bd.conAlcance(alcance, (tx) => this.fila(tx, tipo, aseguradoraId));
    const prueba = await this.probarConexion(
      tipo,
      configCompleta(tipo, f.config),
      this.secretos(f).valores,
      alcance,
    );
    const estado = await this.registrarPrueba(alcance, f, prueba, ahora, ip);
    return { ok: prueba.ok, mensaje: prueba.mensaje, probada_en: ahora.toISOString(), estado };
  }

  /** Guarda resultado y hora (RN-INT-03) y aplica 08: conectada ↔ requiere_revision. */
  private async registrarPrueba(
    alcance: AlcanceSolicitud,
    f: Fila,
    prueba: ResultadoProbe,
    ahora: Date,
    ip: string | undefined,
  ): Promise<EstadoIntegracion> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await tx.$queryRaw`SELECT id FROM integracion WHERE id = ${f.id}::uuid FOR UPDATE`;
      const actual = await tx.integracion.findUniqueOrThrow({
        where: { id: f.id },
        select: { estado: true, config: true },
      });
      const estado = estadoTrasPrueba(actual.estado, prueba.ok);
      await tx.integracion.update({
        where: { id: f.id },
        data: {
          ultima_prueba_en: ahora,
          ultima_prueba_ok: prueba.ok,
          estado,
          config: {
            ...configCompleta(f.tipo, actual.config),
            ...prueba.config,
          } as never,
        },
      });
      await this.auditar(tx, alcance, f, 'integracion.probar', ip, {
        antes: { estado: actual.estado },
        despues: { ok: prueba.ok, estado, resultado: prueba.mensaje },
      });
      return estado;
    });
  }

  /** Destino del correo de prueba: el superadmin, o el remitente si no tiene correo. */
  private async correoDePrueba(alcance: AlcanceSolicitud, config: Record<string, unknown>) {
    const usuario = await this.bd.conSistema((tx) =>
      tx.usuario.findUnique({ where: { id: alcance.usuario_id }, select: { email: true } }),
    );
    return usuario?.email ?? textoDe(config.remitente_administrador, '');
  }

  /**
   * Llamada real al proveedor (RN-INT-03), con las claves indicadas (las guardadas o la candidata de
   * «Rotar»). Correo: SPF, DKIM y DMARC de cada dominio remitente (RN-INT-05) y un correo de prueba.
   * WhatsApp: estado del número en Meta (RN-INT-06).
   */
  private async probarConexion(
    tipo: TipoIntegracion,
    config: Record<string, unknown>,
    secretos: Record<string, string>,
    alcance: AlcanceSolicitud,
  ): Promise<ResultadoProbe> {
    if (tipo === 'correo') {
      const dominios = await this.dominiosRemitentes(config);
      const selector = textoDe(config.selector_dkim, 'resend');
      const verificacion = await Promise.all(dominios.map((d) => this.dns.verificar(d, selector)));
      const configPrueba = { verificacion_dns: verificacion };
      const incompleto = verificacion.find((v) => faltantesDns(v).length > 0);
      if (incompleto !== undefined) {
        return {
          ok: false,
          dnsIncompleto: true,
          mensaje: MENSAJES_INTEGRACION.dnsIncompleto(incompleto.dominio, faltantesDns(incompleto)),
          config: configPrueba,
        };
      }
      const destino = await this.correoDePrueba(alcance, config);
      try {
        await this.correo.enviar({
          para: [destino],
          de: `${NOMBRE_REMITENTE} <${String(config.remitente_administrador)}>`,
          asunto: 'Correo de prueba · NOVIT Learning',
          texto:
            'Este es un correo de prueba de la integración de correo de NOVIT Learning. Si lo recibiste, la conexión funciona.',
          ...(secretos.api_key !== undefined ? { credencial: secretos.api_key } : {}),
        });
      } catch (error) {
        return {
          ok: false,
          mensaje:
            `El proveedor de correo no aceptó el envío de prueba. ${error instanceof Error ? error.message : ''}`.trim(),
          config: configPrueba,
        };
      }
      return {
        ok: true,
        mensaje: `Correo de prueba enviado a ${enmascararDestinoCorreo(destino)}.`,
        config: configPrueba,
      };
    }
    if (tipo === 'whatsapp') {
      const numeroId = typeof config.numero_id === 'string' ? config.numero_id : null;
      const token = secretos.token_acceso;
      if (numeroId === null || token === undefined) {
        return { ok: false, mensaje: MENSAJES_INTEGRACION.sinCredenciales, config: {} };
      }
      try {
        const estado = await this.whatsapp.consultarNumero({ numeroId, token });
        if (!estado.verificado) {
          return {
            ok: false,
            mensaje: MENSAJES_INTEGRACION.numeroSinVerificar,
            config: { numero_verificado: false },
          };
        }
        return {
          ok: true,
          mensaje: 'Número verificado en Meta. La conexión funciona.',
          config: { numero_verificado: true },
        };
      } catch (error) {
        const mensaje =
          error instanceof ErrorProveedorWhatsapp ? error.message : 'No se pudo conectar con Meta.';
        return { ok: false, mensaje, config: {} };
      }
    }
    // Emifast (HU-E01 #76): Emifast es quien llama a la API de entrada. La prueba comprueba que estén
    // el client_id y el client_secret con los que pide su token (RN-INT-17).
    if (tipo === 'emifast') {
      if (textoConfig(config.client_id) === null || secretos.client_secret === undefined) {
        return { ok: false, mensaje: MENSAJES_INTEGRACION.sinCredenciales, config: {} };
      }
      const conRetorno = typeof config.webhook_url === 'string' && config.webhook_url !== '';
      return {
        ok: true,
        mensaje: conRetorno
          ? 'Credenciales listas: Emifast puede pedir su token y enviar empresas y trabajadores.'
          : 'Credenciales listas. Sin URL de retorno, los certificados y el cumplimiento quedan pendientes.',
        config: {},
      };
    }
    return { ok: false, mensaje: MENSAJES_INTEGRACION.sinCredenciales, config: {} };
  }

  /** Dominios que firman los correos: el de administración y el del portal de cada aseguradora. */
  private async dominiosRemitentes(config: Record<string, unknown>): Promise<string[]> {
    const dominios = new Set<string>();
    const admin = dominioDeRemitente(textoDe(config.remitente_administrador, ''));
    if (admin !== null) dominios.add(admin);
    const trabajador = textoDe(config.remitente_trabajador, '');
    if (trabajador.includes('{dominio_portal}')) {
      const aseguradoras = await this.bd.conSistema((tx) =>
        tx.aseguradora.findMany({ select: { dominio: true } }),
      );
      for (const a of aseguradoras) {
        const d = a.dominio.trim().toLowerCase();
        if (d !== '') dominios.add(d);
      }
    } else {
      const d = dominioDeRemitente(trabajador);
      if (d !== null) dominios.add(d);
    }
    return [...dominios];
  }

  // ── POST /integraciones/{tipo}/rotar (RN-INT-02) ───────────────────────────

  async rotar(
    alcance: AlcanceSolicitud,
    tipo: TipoIntegracion,
    aseguradoraId: string | undefined,
    dto: RotarSecretoDto,
    ip: string | undefined,
  ): Promise<ResultadoRotarDto> {
    if (tipo === 'token_2fa') throw conflicto(MENSAJES_INTEGRACION.tokenSinSecreto);
    const campo = CAMPOS_SECRETOS[tipo].find((c) => c.campo === dto.campo);
    if (campo === undefined) {
      throw errorValidacion([
        { campo: 'campo', codigo: 'RN-INT-02', mensaje: 'Esa clave no existe en la integración.' },
      ]);
    }
    this.exigirCifrado();
    const ahora = this.reloj.ahora();
    const f = await this.bd.conAlcance(alcance, (tx) => this.fila(tx, tipo, aseguradoraId));
    const config = configCompleta(tipo, f.config);

    let nuevo: string;
    if (campo.origen === 'generado') {
      nuevo = randomBytes(32).toString('base64url');
    } else {
      const valor = dto.valor?.trim();
      if (valor === undefined || valor === '') {
        throw errorValidacion([
          { campo: 'valor', codigo: 'RN-INT-02', mensaje: 'Pega la clave nueva.' },
        ]);
      }
      // RN-INT-02 (decisión #105): la clave nueva se prueba antes de reemplazar la anterior.
      const aceptada = await this.probarClaveNueva(tipo, campo.campo, valor, config, alcance);
      if (!aceptada) {
        await this.bd.conAlcance(alcance, (tx) =>
          this.auditar(tx, alcance, f, 'integracion.rotar_secreto', ip, {
            despues: { campo: campo.campo, ok: false },
          }),
        );
        throw new ErrorApi('VALIDACION', MENSAJES_INTEGRACION.claveRechazada, 422, [
          { campo: 'valor', codigo: 'RN-INT-02', mensaje: MENSAJES_INTEGRACION.claveRechazada },
        ]);
      }
      nuevo = valor;
    }

    const rotacion: { anteriorVence: string | null } = { anteriorVence: null };
    await this.bd.conAlcance(alcance, async (tx) => {
      const actual = await tx.integracion.findUniqueOrThrow({
        where: { id: f.id },
        select: { id: true, secretos_cifrados: true },
      });
      const secretos = this.secretos(actual);
      const previo = secretos.valores[campo.campo];
      if (campo.conVigenciaAnterior === true && previo !== undefined) {
        const vence = new Date(ahora.getTime() + VIGENCIA_SECRETO_ANTERIOR_MS).toISOString();
        rotacion.anteriorVence = vence;
        secretos.anteriores[campo.campo] = [
          ...(secretos.anteriores[campo.campo] ?? []),
          { valor: previo, vence_en: vence },
        ];
      }
      secretos.valores[campo.campo] = nuevo;
      await tx.integracion.update({
        where: { id: f.id },
        data: {
          secretos_cifrados: new Uint8Array(guardarSecretos(this.cifrado, f.id, secretos, ahora)),
        },
      });
      await this.auditar(tx, alcance, f, 'integracion.rotar_secreto', ip, {
        despues: {
          campo: campo.campo,
          ok: true,
          ...(rotacion.anteriorVence !== null ? { anterior_vence_en: rotacion.anteriorVence } : {}),
        },
      });
    });
    return {
      mensaje:
        rotacion.anteriorVence !== null
          ? 'Se generó una clave nueva. La anterior deja de funcionar en 24 horas.'
          : campo.origen === 'generado'
            ? 'Se generó una clave nueva y reemplazó a la anterior.'
            : 'La clave nueva pasó la prueba y reemplazó a la anterior.',
      anterior_vence_en: rotacion.anteriorVence,
    };
  }

  private exigirCifrado(): void {
    if (this.cifrado === null) {
      throw conflicto(
        'Falta configurar el cifrado de claves (SECRETOS_CLAVE_CIFRADO). Avisa al equipo técnico.',
      );
    }
  }

  private async probarClaveNueva(
    tipo: TipoIntegracion,
    campo: string,
    valor: string,
    config: Record<string, unknown>,
    alcance: AlcanceSolicitud,
  ): Promise<boolean> {
    if (tipo === 'correo' && campo === 'api_key') {
      try {
        await this.correo.enviar({
          para: [await this.correoDePrueba(alcance, config)],
          de: `${NOMBRE_REMITENTE} <${String(config.remitente_administrador)}>`,
          asunto: 'Prueba de la clave nueva · NOVIT Learning',
          texto:
            'Este correo prueba la clave nueva del proveedor de correo. Si lo recibiste, la clave funciona.',
          credencial: valor,
        });
        return true;
      } catch {
        return false;
      }
    }
    if (tipo === 'whatsapp' && campo === 'token_acceso') {
      const numeroId = typeof config.numero_id === 'string' ? config.numero_id : null;
      if (numeroId === null) throw conflicto(MENSAJES_INTEGRACION.sinCredenciales);
      try {
        await this.whatsapp.consultarNumero({ numeroId, token: valor });
        return true;
      } catch {
        return false;
      }
    }
    if (tipo === 'whatsapp' && campo === 'secreto_app') {
      // Meta no tiene una llamada para probar el secreto de la app: se valida su forma (32 hex) y
      // se usa en la firma X-Hub-Signature-256 del webhook.
      return /^[a-f0-9]{32}$/i.test(valor);
    }
    return false;
  }

  // ── POST /integraciones/{tipo}/revelar (RN-SEG-11) ─────────────────────────

  async revelar(
    alcance: AlcanceSolicitud,
    tipo: TipoIntegracion,
    aseguradoraId: string | undefined,
    dto: RevelarSecretoDto,
    ip: string | undefined,
  ): Promise<SecretoReveladoDto> {
    if (tipo === 'token_2fa') throw conflicto(MENSAJES_INTEGRACION.tokenSinSecreto);
    const campo = CAMPOS_SECRETOS[tipo].find((c) => c.campo === dto.campo);
    if (campo === undefined) {
      throw errorValidacion([
        { campo: 'campo', codigo: 'RN-SEG-11', mensaje: 'Esa clave no existe en la integración.' },
      ]);
    }
    const ahora = this.reloj.ahora();
    let reciente = await this.dosPasos.esReciente(alcance.usuario_id, ahora);
    if (!reciente && dto.codigo !== undefined) {
      // Mismo límite que el 2FA del login: el tercer código incorrecto bloquea 15 minutos
      // (RN-SEG-06, decisión #130; T-29 #244).
      const c = await this.dosPasos.confirmar(alcance.usuario_id, dto.codigo, ahora, ip ?? null);
      if (c.resultado === 'bloqueado') {
        throw new ErrorApi('BLOQUEADO', MENSAJES_ACCESO.bloqueado, HttpStatus.LOCKED);
      }
      if (c.resultado === 'incorrecto') {
        throw sinPermisoCon(mensajeCodigoIncorrecto(Math.max(c.restantes, 0)));
      }
      reciente = true;
    }
    if (!reciente) throw sinPermisoCon(MENSAJES_INTEGRACION.dosPasosRequerido);

    const f = await this.bd.conAlcance(alcance, (tx) => this.fila(tx, tipo, aseguradoraId));
    const valor = this.secretos(f).valores[campo.campo];
    if (valor === undefined) throw conflicto(MENSAJES_INTEGRACION.sinClave);
    await this.bd.conAlcance(alcance, (tx) =>
      this.auditar(tx, alcance, f, 'integracion.revelar_secreto', ip, {
        despues: { campo: campo.campo },
      }),
    );
    return { campo: campo.campo, valor };
  }

  // ── Emifast (HU-E01, etapa 3) ──────────────────────────────────────────────

  /** «Sincronizar ahora» (RN-INT-14, HU-E01 #76): máximo 1 cada 10 minutos. */
  sincronizar(aseguradoraId: string | undefined): Promise<ResumenSincronizacion> {
    return this.emifast.manual(aseguradoraId);
  }

  /** Historial de sincronizaciones con sus errores (RN-INT-15). */
  sincronizaciones(aseguradoraId: string | undefined): Promise<SincronizacionHistorial[]> {
    return this.emifast.historial(aseguradoraId);
  }

  /**
   * ¿El client_secret que presenta Emifast es válido? Vale el actual y, 24 horas después de
   * «Rotar», también el anterior (RN-INT-02, CP-INT-04). Lo usará el token client_credentials de
   * HU-E01 (RN-INT-17).
   */
  async secretoEmifastValido(
    aseguradoraId: string,
    presentado: string,
    ahora: Date,
  ): Promise<boolean> {
    const f = await this.bd.conSistema((tx) =>
      tx.integracion.findFirst({
        where: { tipo: 'emifast', aseguradora_id: aseguradoraId },
        select: { id: true, secretos_cifrados: true },
      }),
    );
    if (f === null) return false;
    const s = this.secretos(f);
    return secretoVigente(
      presentado,
      s.valores.client_secret,
      s.anteriores.client_secret ?? [],
      ahora,
      igualesEnTiempoConstante,
    );
  }
}

function sinPermisoCon(mensaje: string): ErrorApi {
  const e = sinPermiso();
  return new ErrorApi(e.codigo, mensaje, HttpStatus.FORBIDDEN);
}
