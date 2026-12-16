import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { rangoTrabajadoresBase, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';

/**
 * «Leads → cotización SCTR» (RN-INT-16, P-138 #259, CP-INT-09). La cotización va detrás de la
 * interfaz CotizacionEmifast (decisión #33). Mientras NOVIT no entregue la documentación de la API
 * de Emifast se usa la implementación «sin conexión», que no llama a nadie y deja el pedido en la
 * actividad de la integración Emifast. Cuando llegue la API, la implementación real reintentará 3
 * veces (como RN-NOT-03) y registrará el error en la actividad.
 */

/** Tema (nombre lógico) de la cola. Su consumidor está en consumidores-vercel.ts. */
export const TEMA_COTIZACION_LEADS = 'leads-cotizacion';

/** Clave del flujo en la tarjeta de Emifast (HU-S04 #75), desactivado por defecto. */
export const FLUJO_LEADS_COTIZACION = 'emifast.leads_cotizacion';

/** Acciones de auditoría que muestra la actividad de la integración Emifast. */
export const ACCION_COTIZACION_PENDIENTE = 'integracion.cotizacion_pendiente';
export const ACCION_COTIZACION_SIN_RUC = 'integracion.cotizacion_sin_ruc';
export const ACCION_COTIZACION_YA_CLIENTE = 'integracion.cotizacion_ya_cliente';

/** Datos que se enviarán a Emifast (P-138): RUC, razón social, rango, contacto, correo y celular. */
export interface DatosCotizacion {
  lead_id: string;
  ruc: string;
  razon_social: string;
  rango_trabajadores: string;
  contacto: string;
  email: string;
  celular: string;
}

export interface CotizacionEmifast {
  cotizar(integracionId: string, datos: DatosCotizacion): Promise<void>;
}

export const COTIZACION_EMIFAST = Symbol('COTIZACION_EMIFAST');

/** Implementación sin conexión (P-138): deja «Cotización pendiente…» en la actividad. */
@Injectable()
export class CotizacionEmifastSinConexion implements CotizacionEmifast {
  constructor(private readonly bd: BaseDatos) {}

  async cotizar(integracionId: string, datos: DatosCotizacion): Promise<void> {
    await this.bd.conSistema(async (tx) => {
      // Una segunda entrega de la cola no repite la actividad.
      if (await yaRegistrado(tx, ACCION_COTIZACION_PENDIENTE, integracionId, datos.lead_id)) return;
      await registrarAuditoria(tx, {
        usuario_id: null,
        empresa_id: null,
        accion: ACCION_COTIZACION_PENDIENTE,
        entidad: 'integracion',
        entidad_id: integracionId,
        despues: { lead_id: datos.lead_id, empresa: datos.razon_social, ruc: datos.ruc },
      });
    });
  }
}

async function yaRegistrado(
  tx: TransaccionPrisma,
  accion: string,
  integracionId: string,
  leadId: string,
): Promise<boolean> {
  const n = await tx.registroAuditoria.count({
    where: {
      accion,
      entidad: 'integracion',
      entidad_id: integracionId,
      despues: { path: ['lead_id'], equals: leadId },
    },
  });
  return n > 0;
}

interface CargaCotizacion {
  lead_id: string;
}

/**
 * Decide qué pasa con un lead nuevo (RN-INT-16) y procesa la cola:
 * - Flujo desactivado: nada.
 * - Sin RUC o ya cliente: no se envía, y la actividad lo dice.
 * - Con RUC válido y no cliente: se encola hacia CotizacionEmifast.
 */
@Injectable()
export class CotizacionLeads implements OnModuleInit {
  private readonly registro = new Logger(CotizacionLeads.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(COTIZACION_EMIFAST) private readonly cotizacion: CotizacionEmifast,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaCotizacion>(TEMA_COTIZACION_LEADS, async (carga) => {
      await this.procesar(carga.lead_id);
    });
  }

  /** Llamado al recibir el lead, después de confirmar su alta. */
  async alRecibir(leadId: string): Promise<'desactivado' | 'sin_ruc' | 'ya_cliente' | 'encolado'> {
    const decision = await this.bd.conSistema(async (tx) => {
      const lead = await tx.lead.findUniqueOrThrow({
        where: { id: leadId },
        select: {
          aseguradora_id: true,
          ruc: true,
          empresa_nombre: true,
          empresa_existente_id: true,
        },
      });
      const integracionId = await integracionConFlujo(tx, lead.aseguradora_id);
      if (integracionId === null) return { tipo: 'desactivado' as const };
      if (lead.ruc === null || lead.empresa_existente_id !== null) {
        const tipo = lead.ruc === null ? ('sin_ruc' as const) : ('ya_cliente' as const);
        await registrarAuditoria(tx, {
          usuario_id: null,
          empresa_id: null,
          accion: tipo === 'sin_ruc' ? ACCION_COTIZACION_SIN_RUC : ACCION_COTIZACION_YA_CLIENTE,
          entidad: 'integracion',
          entidad_id: integracionId,
          despues: { lead_id: leadId, empresa: lead.empresa_nombre },
        });
        return { tipo };
      }
      return { tipo: 'encolar' as const };
    });
    if (decision.tipo !== 'encolar') return decision.tipo;
    await this.colas.encolar(TEMA_COTIZACION_LEADS, { lead_id: leadId } satisfies CargaCotizacion, {
      claveIdempotencia: `lead-cotizacion:${leadId}`,
    });
    return 'encolado';
  }

  /** Job de la cola: arma los datos y los entrega a la implementación de CotizacionEmifast. */
  async procesar(leadId: string): Promise<void> {
    const preparado = await this.bd.conSistema(async (tx) => {
      const lead = await tx.lead.findUnique({
        where: { id: leadId },
        select: {
          aseguradora_id: true,
          ruc: true,
          empresa_nombre: true,
          rango_trabajadores: true,
          contacto_nombre: true,
          email: true,
          celular: true,
        },
      });
      if (lead === null || lead.ruc === null) return null;
      const integracionId = await integracionConFlujo(tx, lead.aseguradora_id);
      if (integracionId === null) return null;
      return {
        integracionId,
        datos: {
          lead_id: leadId,
          ruc: lead.ruc,
          razon_social: lead.empresa_nombre,
          rango_trabajadores: rangoTrabajadoresBase(lead.rango_trabajadores),
          contacto: lead.contacto_nombre,
          email: lead.email,
          celular: lead.celular,
        } satisfies DatosCotizacion,
      };
    });
    if (preparado === null) {
      this.registro.log(`El lead ${leadId} ya no se envía a cotizar (flujo apagado o sin RUC).`);
      return;
    }
    await this.cotizacion.cotizar(preparado.integracionId, preparado.datos);
  }
}

/**
 * Id de la integración Emifast de la aseguradora si tiene el flujo «Leads → cotización SCTR»
 * activado (sin fila, el valor por defecto: desactivado). Si no, null. RN-INT-16 solo mira el flujo:
 * mientras no exista la API de Emifast la integración puede seguir inactiva (P-138).
 */
async function integracionConFlujo(
  tx: TransaccionPrisma,
  aseguradoraId: string,
): Promise<string | null> {
  const integracion = await tx.integracion.findFirst({
    where: { tipo: 'emifast', aseguradora_id: aseguradoraId },
    select: {
      id: true,
      flujos: { where: { clave: FLUJO_LEADS_COTIZACION }, select: { activo: true } },
    },
  });
  if (integracion === null) return null;
  return integracion.flujos.some((f) => f.activo) ? integracion.id : null;
}
