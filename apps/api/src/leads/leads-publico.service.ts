import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { rangoTrabajadoresBase } from '@novit/db';
import {
  CLAVE_MARCA_PREDETERMINADA,
  enlaceDelCorreo,
  ETIQUETAS_RANGO_TRABAJADORES,
  MENSAJE_CAPTCHA_LEAD,
  MENSAJE_LEAD_RECIBIDO,
  MENSAJE_PRIVACIDAD_LEAD,
  marcaPorClave,
  textoDeMarca,
  validarLeadPublico,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { Notificaciones } from '../notificaciones/notificaciones.service.js';
import { VERIFICADOR_CAPTCHA, type VerificadorCaptcha } from './captcha.js';
import { CotizacionLeads } from './cotizacion-emifast.js';
import type { CrearLeadPublicoDto, LeadRecibidoRespuesta } from './leads.dto.js';
import {
  consultarCupoLeads,
  errorLimiteLeads,
  registrarLeadRecibido,
  reservarCupoLeads,
} from './limite-leads.js';

/** Mensaje que la especificación no fija (pregunta funcional de HU-S03): el formulario no sirve. */
export const MENSAJE_FORMULARIO_NO_DISPONIBLE =
  'Este formulario no está disponible. Inténtalo más tarde.';

/** Ruta de la bandeja en la web (enlace del aviso y de la campana). */
export const RUTA_LEADS = '/consola/leads';

/**
 * POST /public/leads (HU-S03 #92; RN-LEA-01, RN-LEA-02, RN-LEA-05, RN-INT-16; P-137 #258):
 * 1. Límite de 5 leads creados por IP por hora (429 LIMITE con Retry-After). Solo cuentan los que
 *    se crearon: un captcha inválido o un campo mal escrito no gastan el cupo. La cuenta está en la
 *    base y se reserva en la transacción que inserta el lead, con bloqueo asesor por IP (#358).
 * 2. Captcha detrás de VerificadorCaptcha (422 y no se crea).
 * 3. Campos de RN-LEA-01; el RUC, si viene, con RN-ORG-01 (CP-LEA-03).
 * 4. Inserta con lead_publico_crear (SECURITY DEFINER, T-33 #262), que marca «Ya es cliente».
 * 5. Avisa a todos los admin_aseguradora activos de la aseguradora (RN-LEA-05, #46), por correo y por
 *    WhatsApp si lo aceptaron (P-105, P-135), con la campana; de noche esperan a las 07:00 (RN-NOT-02).
 * 6. RN-INT-16: con el flujo activado, la cotización SCTR.
 * Un aviso o una cotización que fallan no deshacen el lead: el formulario ya respondió.
 */
@Injectable()
export class LeadsPublicoService {
  private readonly registro = new Logger(LeadsPublicoService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    private readonly cotizacion: CotizacionLeads,
    @Inject(VERIFICADOR_CAPTCHA) private readonly captcha: VerificadorCaptcha,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async crear(dto: CrearLeadPublicoDto, ip: string | null): Promise<LeadRecibidoRespuesta> {
    const { id: aseguradoraId, clave } = await this.aseguradora(
      dto.aseguradora_id ?? null,
      dto.marca ?? null,
    );
    // La cuenta es por IP y aseguradora: con una sola aseguradora (FeSeguros) es la de RN-LEA-01.
    // Primero una consulta sin bloqueo, para no gastar el captcha de una IP que ya llegó al tope; la
    // reserva que vale es la de la transacción que inserta (#358).
    const turno = await this.bd.conSistema((tx) => consultarCupoLeads(tx, ip, aseguradoraId));
    if (!turno.admitida) throw errorLimiteLeads(turno.esperaSegundos);
    const respuesta = typeof dto.captcha === 'string' ? dto.captcha.trim() : '';
    if (!(await this.captcha.verificar(respuesta, ip))) {
      throw new ErrorApi('VALIDACION', MENSAJE_CAPTCHA_LEAD, HttpStatus.UNPROCESSABLE_ENTITY, [
        { campo: 'captcha', codigo: 'RN-LEA-01', mensaje: MENSAJE_CAPTCHA_LEAD },
      ]);
    }
    const v = validarLeadPublico(dto as Record<string, unknown>);
    if (!v.ok) {
      const sinPrivacidad = v.errores.some((e) => e.campo === 'acepta_privacidad');
      throw new ErrorApi(
        'VALIDACION',
        sinPrivacidad ? MENSAJE_PRIVACIDAD_LEAD : 'Hay campos inválidos.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        v.errores.map((e) => ({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje })),
      );
    }
    const d = v.valor;
    const id = await this.bd.conSistema(async (tx) => {
      await reservarCupoLeads(tx, ip, aseguradoraId);
      const filas = await tx.$queryRaw<{ id: string | null }[]>`
        SELECT lead_publico_crear(
          ${aseguradoraId}::uuid, ${d.empresa_nombre}, ${d.ruc}, ${d.contacto_nombre}, ${d.cargo},
          ${d.email}, ${d.celular}, ${d.rango_trabajadores}::rango_trabajadores, ${d.mensaje}, true,
          ${d.utm === null ? null : JSON.stringify(d.utm)}::jsonb
        )::text AS id`;
      const creado = filas[0]?.id ?? null;
      if (creado === null) {
        throw new ErrorApi(
          'VALIDACION',
          MENSAJE_FORMULARIO_NO_DISPONIBLE,
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      await registrarLeadRecibido(tx, creado, ip);
      return creado;
    });
    await this.avisar(id);
    try {
      await this.cotizacion.alRecibir(id);
    } catch (error) {
      this.registro.error(
        `No se pudo pedir la cotización SCTR del lead ${id}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
    return { mensaje: textoDeMarca(MENSAJE_LEAD_RECIBIDO, marcaPorClave(clave)) };
  }

  /**
   * La aseguradora del formulario, por su identificador o su marca. Sin ellos, la única activa; si hay
   * varias (T-172 #625), la predeterminada, que es la del formulario de siempre. Si no, 422.
   */
  private async aseguradora(
    pedida: string | null,
    marca: string | null,
  ): Promise<{ id: string; clave: string }> {
    const activas = await this.bd.conSistema((tx) =>
      tx.aseguradora.findMany({
        where: {
          estado: 'activa',
          ...(pedida === null ? {} : { id: pedida }),
          ...(marca === null ? {} : { clave: marca }),
        },
        select: { id: true, clave: true },
      }),
    );
    const unica =
      activas.length === 1
        ? activas[0]
        : activas.find((a) => a.clave === CLAVE_MARCA_PREDETERMINADA);
    if (unica === undefined) {
      throw new ErrorApi(
        'VALIDACION',
        MENSAJE_FORMULARIO_NO_DISPONIBLE,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return unica;
  }

  /**
   * RN-LEA-05 y RN-LEA-02: aviso de lead nuevo a todos los admin_aseguradora activos de la
   * aseguradora; si el RUC ya es cliente, con la plantilla que lo dice (CP-LEA-04). Correo con la
   * campana y, aparte, WhatsApp si lo aceptaron (CP-LEA-06). Cada envío tiene clave de idempotencia.
   */
  async avisar(leadId: string): Promise<number> {
    const { lead, admins } = await this.bd.conSistema(async (tx) => {
      const lead = await tx.lead.findUniqueOrThrow({
        where: { id: leadId },
        select: {
          aseguradora_id: true,
          empresa_nombre: true,
          ruc: true,
          contacto_nombre: true,
          email: true,
          celular: true,
          rango_trabajadores: true,
          empresa_existente_id: true,
          aseguradora: { select: { razon_social: true } },
        },
      });
      const admins = await tx.usuario.findMany({
        where: {
          empresa_id: null,
          aseguradora_id: lead.aseguradora_id,
          eliminado_en: null,
          estado: 'activo',
          roles: { some: { rol: { clave: 'admin_aseguradora' } } },
        },
        select: { id: true, nombres: true },
        orderBy: { creado_en: 'asc' },
      });
      return { lead, admins };
    });
    const cliente = lead.empresa_existente_id !== null;
    const plantilla = cliente ? 'lead_nuevo_cliente' : 'lead_nuevo';
    const rango = ETIQUETAS_RANGO_TRABAJADORES[rangoTrabajadoresBase(lead.rango_trabajadores)];
    const titulo = recortar(
      cliente
        ? `Nuevo lead de un cliente: ${lead.empresa_nombre}`
        : `Nuevo lead: ${lead.empresa_nombre}`,
      120,
    );
    let avisos = 0;
    for (const admin of admins) {
      const variables = {
        nombre: admin.nombres,
        portal: lead.aseguradora.razon_social,
        empresa: lead.empresa_nombre,
        ruc: lead.ruc ?? '',
        contacto: lead.contacto_nombre,
        celular: lead.celular,
        correo: lead.email,
        rango,
        enlace: enlaceDelCorreo('lead_nuevo', this.config.WEB_ORIGEN, { lead_id: leadId }),
      };
      for (const canal of ['correo', 'whatsapp'] as const) {
        try {
          await this.notificaciones.enviar({
            plantilla,
            usuario_id: admin.id,
            empresa_id: null,
            origen: 'aviso',
            audiencia: 'administracion',
            canales: [canal],
            clave_idempotencia: `lead:${leadId}:${admin.id}:${canal}`,
            variables,
            ...(canal === 'correo'
              ? { campana: { tipo: 'lead', titulo, enlace: `${RUTA_LEADS}/${leadId}` } }
              : {}),
          });
          avisos += 1;
        } catch (error) {
          // Un aviso que no se pudo pedir no detiene los demás ni deshace el lead.
          this.registro.error(
            `No se pudo avisar por ${canal} del lead ${leadId} a ${admin.id}.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    }
    return avisos;
  }
}

function recortar(texto: string, largo: number): string {
  return texto.length > largo ? `${texto.slice(0, largo - 1)}…` : texto;
}
