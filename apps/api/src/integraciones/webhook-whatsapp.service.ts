import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { celularNacional, esRespuestaBaja } from '@novit/reglas';
import { igualesEnTiempoConstante } from '../acceso/criptografia.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../seguridad/cifrado-secretos.js';
import { leerSecretos } from './secretos-integracion.js';

/** Aviso de la Cloud API de Meta («Webhooks»). Solo se leen los campos que se usan. */
export interface EventoWhatsapp {
  object?: unknown;
  entry?: {
    changes?: {
      value?: {
        statuses?: { id?: unknown; status?: unknown; errors?: { title?: unknown }[] }[];
        messages?: { from?: unknown; type?: unknown; text?: { body?: unknown } }[];
      };
    }[];
  }[];
}

export interface ResultadoWebhookWhatsapp {
  estados: number;
  bajas: number;
}

/** Orden de los estados de entrega: un aviso atrasado nunca hace retroceder el envío. */
const ORDEN: Record<string, number> = { enviado: 1, entregado: 2, leido: 3 };

const ESTADO_META: Record<string, 'enviado' | 'entregado' | 'leido' | 'fallido'> = {
  sent: 'enviado',
  delivered: 'entregado',
  read: 'leido',
  failed: 'fallido',
};

/**
 * Webhook de WhatsApp (RN-INT-06; P-106 #204, punto 5): estados de entrega de cada envío y la
 * respuesta «BAJA», que retira el consentimiento (RN-NOT-05, CP-NOT-06). Sin sesión y fuera del
 * alcance por empresa: lo autentica la firma X-Hub-Signature-256 con el secreto de la app de Meta.
 * Un evento repetido no cambia nada.
 */
@Injectable()
export class WebhookWhatsappService {
  private readonly logger = new Logger(WebhookWhatsappService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CIFRADO_SECRETOS) private readonly cifrado: CifradoSecretos | null,
  ) {}

  private async secretos(): Promise<Record<string, string>> {
    const f = await this.bd.conSistema((tx) =>
      tx.integracion.findFirst({
        where: { tipo: 'whatsapp', aseguradora_id: null },
        select: { id: true, secretos_cifrados: true },
      }),
    );
    if (f === null) return {};
    try {
      return leerSecretos(this.cifrado, f.id, f.secretos_cifrados).valores;
    } catch {
      return {};
    }
  }

  /** Verificación de la suscripción de Meta (GET): devuelve el desafío si el token coincide. */
  async verificarSuscripcion(
    modo: string | undefined,
    token: string | undefined,
    desafio: string | undefined,
  ): Promise<string | null> {
    if (modo !== 'subscribe' || !token || !desafio) return null;
    const esperado = (await this.secretos()).token_verificacion;
    if (esperado === undefined || !igualesEnTiempoConstante(token, esperado)) return null;
    return desafio.slice(0, 200);
  }

  /** ¿La firma «sha256=<hex>» corresponde al cuerpo con el secreto de la app? */
  async firmaValida(firma: string | undefined, cuerpo: Buffer | undefined): Promise<boolean> {
    if (!firma?.startsWith('sha256=') || cuerpo === undefined) return false;
    const secreto = (await this.secretos()).secreto_app;
    if (secreto === undefined) return false;
    const esperada = createHmac('sha256', secreto).update(cuerpo).digest();
    const recibida = Buffer.from(firma.slice('sha256='.length), 'hex');
    return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
  }

  async registrar(evento: EventoWhatsapp): Promise<ResultadoWebhookWhatsapp> {
    const resultado: ResultadoWebhookWhatsapp = { estados: 0, bajas: 0 };
    for (const entrada of evento.entry ?? []) {
      for (const cambio of entrada.changes ?? []) {
        for (const s of cambio.value?.statuses ?? []) {
          if (await this.estado(s)) resultado.estados += 1;
        }
        for (const m of cambio.value?.messages ?? []) {
          if (typeof m.from !== 'string' || m.type !== 'text') continue;
          const texto = m.text?.body;
          if (typeof texto === 'string' && esRespuestaBaja(texto)) {
            resultado.bajas += await this.baja(m.from);
          }
        }
      }
    }
    return resultado;
  }

  /** Estado de entrega (CP-INT-07): enviado → entregado → leido; failed deja el envío fallido. */
  private async estado(s: {
    id?: unknown;
    status?: unknown;
    errors?: { title?: unknown }[];
  }): Promise<boolean> {
    if (typeof s.id !== 'string' || typeof s.status !== 'string') return false;
    const nuevo = ESTADO_META[s.status];
    if (nuevo === undefined) return false;
    return this.bd.conSistema(async (tx) => {
      const envio = await tx.envioMensaje.findFirst({
        where: { proveedor_id: s.id as string, canal: 'whatsapp' },
        select: { id: true, estado: true },
      });
      if (envio === null) return false;
      if (nuevo === 'fallido') {
        if (!['enviado', 'en_cola'].includes(envio.estado)) return false;
        const titulo = s.errors?.[0]?.title;
        await tx.envioMensaje.update({
          where: { id: envio.id },
          data: {
            estado: 'fallido',
            error: `Meta no entregó el mensaje${typeof titulo === 'string' ? `: ${titulo.slice(0, 200)}` : '.'}`,
          },
        });
        return true;
      }
      const actual = ORDEN[envio.estado];
      if (actual === undefined || (ORDEN[nuevo] ?? 0) <= actual) return false;
      await tx.envioMensaje.update({ where: { id: envio.id }, data: { estado: nuevo } });
      return true;
    });
  }

  /**
   * «BAJA» (RN-NOT-05, CP-NOT-06): retira el consentimiento de las cuentas con ese celular. Queda
   * quién lo registró (la propia persona) y la auditoría con el antes y el después.
   */
  private async baja(desde: string): Promise<number> {
    const celular = celularNacional(desde);
    if (celular === null) return 0;
    return this.bd.conSistema(async (tx: TransaccionPrisma) => {
      const usuarios = await tx.usuario.findMany({
        where: {
          celular: { in: [celular, `51${celular}`, `+51${celular}`] },
          acepta_whatsapp: true,
          eliminado_en: null,
        },
        select: { id: true, empresa_id: true },
      });
      for (const u of usuarios) {
        await tx.usuario.update({
          where: { id: u.id },
          data: {
            acepta_whatsapp: false,
            fecha_aceptacion_whatsapp: null,
            whatsapp_registrado_por: u.id,
          },
        });
        await registrarAuditoria(tx, {
          usuario_id: u.id,
          empresa_id: u.empresa_id,
          accion: 'usuario.consentimiento_whatsapp',
          entidad: 'usuario',
          entidad_id: u.id,
          antes: { acepta_whatsapp: true },
          despues: { acepta_whatsapp: false, origen: 'respuesta_baja' },
        });
      }
      if (usuarios.length > 0) {
        this.logger.log(`«BAJA» por WhatsApp: ${usuarios.length} cuenta(s) sin consentimiento.`);
      }
      return usuarios.length;
    });
  }
}
