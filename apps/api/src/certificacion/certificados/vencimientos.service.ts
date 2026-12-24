import { Inject, Injectable, Logger } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  enlaceDelCorreo,
  type EstadoCertificado,
  fechaCorta,
  fechaDeLima,
  tituloCertificadoPorVencer,
  transicionCertificado,
  transicionesDelDia,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { errorDeRegla } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { AvisosPorHecho } from '../../notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { CertificadosService } from './certificados.service.js';
import { crearRecertificacion, emitirCertificado, vencerMatricula } from './emision.js';

/** Resultado de una corrida del job diario (para el registro y las pruebas). */
export interface ResumenVencimientos {
  /** Certificados emitidos para lo aprobado antes de la etapa 2 (P-103, punto 2). */
  emitidos: number;
  por_vencer: number;
  vencidos: number;
  recertificaciones: number;
  /** Avisos pedidos al servicio de notificaciones (trabajadores y resúmenes a admins). */
  avisos: number;
}

interface PasoACertificado {
  id: string;
  empresa_id: string;
  usuario_id: string;
  curso_id: string;
  curso: string;
  vence_en: Date;
  final: EstadoCertificado;
  recertificacion: string | null;
}

const ESTADOS_QUE_CAMBIAN: EstadoCertificado[] = ['vigente', 'por_vencer'];

/**
 * Ámbito de una corrida. El job diario corre para todas las empresas; la corrida a mano
 * (`tarea:certificados --empresa=<id>`) y las pruebas pueden limitarla a algunas empresas.
 */
export interface AmbitoVencimientos {
  empresa_ids?: readonly string[];
}

const deEmpresas = (a: AmbitoVencimientos) =>
  a.empresa_ids === undefined ? {} : { empresa_id: { in: [...a.empresa_ids] } };

/**
 * Job diario de certificados, 00:05 de Lima (RN-CER-04, RN-CER-05; P-103 #201, puntos 2 a 4):
 * 1. Emite los certificados de las matrículas `aprobado` o `vencido` que no tienen (lo aprobado
 *    antes de la etapa 2), sin avisos. Es la «tarea única» de P-103: después ya no encuentra nada.
 * 2. `vigente → por_vencer` según los días de alerta de cada empresa: crea la recertificación sin
 *    duplicar y avisa al trabajador (uno por certificado) y a cada admin_empresa activo (un resumen
 *    por empresa). Los avisos salen desde las 07:00 (RN-NOT-02, lo hace el servicio de T-24).
 * 3. `por_vencer → vencido` al pasar vence_en; la matrícula que lo obtuvo pasa a `vencido` (08).
 * Corre también para las empresas suspendidas, pero sin avisos (#146). Cada certificado va en su
 * propia transacción con el contexto del sistema; uno que falla no detiene a los demás y el día
 * siguiente lo retoma (transicionesDelDia recupera los días que no corrió).
 */
@Injectable()
export class VencimientosService {
  private readonly logger = new Logger('VencimientosCertificados');

  constructor(
    private readonly bd: BaseDatos,
    private readonly certificados: CertificadosService,
    private readonly notificaciones: Notificaciones,
    private readonly avisos: AvisosPorHecho,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async procesar(
    ahora: Date = new Date(),
    ambito: AmbitoVencimientos = {},
  ): Promise<ResumenVencimientos> {
    const hoy = fechaDeLima(ahora);
    const emitidos = await this.emitirPendientes(ahora, ambito);
    const pasos = await this.aplicarTransiciones(ahora, hoy, ambito);
    const porVencer = pasos.filter((p) => p.final === 'por_vencer');
    const avisos = await this.avisar(porVencer);
    const resumen: ResumenVencimientos = {
      emitidos,
      por_vencer: porVencer.length,
      vencidos: pasos.filter((p) => p.final === 'vencido').length,
      recertificaciones: pasos.filter((p) => p.recertificacion !== null).length,
      avisos,
    };
    this.logger.log(
      `Job de certificados del ${hoy.toISOString().slice(0, 10)}: ${JSON.stringify(resumen)}`,
    );
    return resumen;
  }

  /**
   * P-103, punto 2: certificados de lo aprobado antes de la etapa 2. emitido_en es la fecha del
   * intento aprobado; el estado, el que corresponde a hoy, con su recertificación si queda por vencer
   * o vencido. Sin avisos ni campana, salvo el correo curso_aprobado de lo aprobado desde que ese
   * correo existe (T-135 #562): el certificado se emitió después y sale ahora. Idempotente: la segunda corrida no crea nada (CP-CER-14).
   */
  async emitirPendientes(ahora: Date, ambito: AmbitoVencimientos = {}): Promise<number> {
    const hoy = fechaDeLima(ahora);
    const pendientes = await this.bd.conSistema((tx) =>
      tx.matricula.findMany({
        where: {
          estado: { in: ['aprobado', 'vencido'] },
          certificados: { none: {} },
          ...deEmpresas(ambito),
        },
        select: { id: true },
        orderBy: { creado_en: 'asc' },
      }),
    );
    let emitidos = 0;
    const nuevos: string[] = [];
    const porAvisar: string[] = [];
    const desde = pendientes.length === 0 ? null : await this.avisoDeAprobadoDesde();
    for (const { id } of pendientes) {
      try {
        const c = await this.bd.conSistema(async (tx) => {
          await bloquearMatricula(tx, id);
          const aprobado_en = await momentoDeAprobacion(tx, id);
          if (aprobado_en === null) return null;
          const emitido = await emitirCertificado(tx, id, { aprobado_en, hoy });
          return emitido === null ? null : { ...emitido, aprobado_en };
        });
        if (c !== null) {
          emitidos += 1;
          nuevos.push(c.id);
          if (desde !== null && c.aprobado_en >= desde) porAvisar.push(id);
        }
      } catch (error) {
        this.logger.error(`No se pudo emitir el certificado de la matrícula ${id}.`, error);
      }
    }
    for (const id of nuevos) await this.certificados.encolarPdf(id);
    await this.avisos.cursosAprobados(porAvisar);
    return emitidos;
  }

  /** Desde cuándo existe el correo curso_aprobado: lo aprobado antes no avisa (T-135 #562). */
  private async avisoDeAprobadoDesde(): Promise<Date | null> {
    const p = await this.bd.conSistema((tx) =>
      tx.plantillaMensaje.findUnique({
        where: { clave_canal: { clave: 'curso_aprobado', canal: 'correo' } },
        select: { creado_en: true },
      }),
    );
    return p?.creado_en ?? null;
  }

  private async aplicarTransiciones(
    ahora: Date,
    hoy: Date,
    ambito: AmbitoVencimientos,
  ): Promise<PasoACertificado[]> {
    const candidatos = await this.bd.conSistema((tx) =>
      tx.certificado.findMany({
        where: {
          estado: { in: ESTADOS_QUE_CAMBIAN },
          vence_en: { lte: sumarDias(hoy, 90) },
          ...deEmpresas(ambito),
        },
        select: {
          id: true,
          estado: true,
          vence_en: true,
          empresa: { select: { alerta_vencimiento_dias: true } },
        },
      }),
    );
    const pasos: PasoACertificado[] = [];
    for (const c of candidatos) {
      if (
        transicionesDelDia(c.estado, c.vence_en, hoy, c.empresa.alerta_vencimiento_dias).length ===
        0
      ) {
        continue;
      }
      try {
        const paso = await this.bd.conSistema((tx) => transicionar(tx, c.id, hoy, ahora));
        if (paso !== null) pasos.push(paso);
      } catch (error) {
        this.logger.error(`No se pudo actualizar el certificado ${c.id}.`, error);
      }
    }
    return pasos;
  }

  /** RN-CER-05 con P-103, punto 4. Devuelve cuántos avisos pidió. */
  private async avisar(porVencer: readonly PasoACertificado[]): Promise<number> {
    if (porVencer.length === 0) return 0;
    const empresas = await this.bd.conSistema((tx) =>
      tx.empresa.findMany({
        where: { id: { in: [...new Set(porVencer.map((p) => p.empresa_id))] } },
        select: {
          id: true,
          razon_social: true,
          estado: true,
          eliminado_en: true,
          alerta_vencimiento_dias: true,
          usuarios: {
            where: {
              estado: 'activo',
              eliminado_en: null,
              roles: { some: { rol: { clave: 'admin_empresa' } } },
            },
            select: { id: true, nombres: true },
          },
        },
      }),
    );
    const trabajadores = new Map(
      (
        await this.bd.conSistema((tx) =>
          tx.usuario.findMany({
            where: { id: { in: porVencer.map((p) => p.usuario_id) } },
            select: { id: true, nombres: true },
          }),
        )
      ).map((u) => [u.id, u.nombres]),
    );
    let avisos = 0;
    for (const empresa of empresas) {
      // #146: las empresas suspendidas o dadas de baja no reciben avisos.
      if (empresa.estado !== 'activa' || empresa.eliminado_en !== null) continue;
      const suyos = porVencer.filter((p) => p.empresa_id === empresa.id);
      for (const p of suyos) {
        const enlace = `/cursos/${p.curso_id}`;
        avisos += await this.pedir(() =>
          this.notificaciones.enviar({
            plantilla: 'certificado_por_vencer',
            usuario_id: p.usuario_id,
            empresa_id: p.empresa_id,
            variables: {
              nombre: trabajadores.get(p.usuario_id) ?? '',
              curso: p.curso,
              vence_en: fechaCorta(p.vence_en),
              enlace: enlaceDelCorreo('certificado_por_vencer', this.config.WEB_ORIGEN, {
                curso_id: p.curso_id,
              }),
            },
            origen: 'aviso',
            audiencia: 'trabajador',
            campana: {
              tipo: 'vencimiento',
              titulo: tituloCertificadoPorVencer(p.curso, p.vence_en),
              enlace,
            },
          }),
        );
      }
      for (const admin of empresa.usuarios) {
        avisos += await this.pedir(() =>
          this.notificaciones.enviar({
            plantilla: 'certificados_por_vencer_resumen',
            usuario_id: admin.id,
            empresa_id: empresa.id,
            variables: {
              nombre: admin.nombres,
              empresa: empresa.razon_social,
              cantidad: String(suyos.length),
              dias: String(empresa.alerta_vencimiento_dias),
              enlace: enlaceDelCorreo('certificados_por_vencer_resumen', this.config.WEB_ORIGEN),
            },
            origen: 'aviso',
            audiencia: 'administracion',
          }),
        );
      }
    }
    return avisos;
  }

  /** Un aviso que falla se registra y no detiene a los demás. */
  private async pedir(envio: () => Promise<unknown>): Promise<number> {
    try {
      await envio();
      return 1;
    } catch (error) {
      this.logger.error('No se pudo pedir un aviso de certificado por vencer.', error);
      return 0;
    }
  }
}

/** Aplica las transiciones del día a un certificado, con la fila bloqueada (dos corridas no se pisan). */
async function transicionar(
  tx: TransaccionPrisma,
  id: string,
  hoy: Date,
  ahora: Date,
): Promise<PasoACertificado | null> {
  await tx.$queryRaw`SELECT id FROM certificado WHERE id = ${id}::uuid FOR UPDATE`;
  const c = await tx.certificado.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      estado: true,
      vence_en: true,
      empresa_id: true,
      usuario_id: true,
      matricula_id: true,
      curso: { select: { id: true, titulo: true } },
      empresa: { select: { alerta_vencimiento_dias: true } },
    },
  });
  const destinos = transicionesDelDia(c.estado, c.vence_en, hoy, c.empresa.alerta_vencimiento_dias);
  if (destinos.length === 0) return null;
  let actual = c.estado;
  let recertificacion: string | null = null;
  for (const destino of destinos) {
    const paso = transicionCertificado(actual, destino);
    if (!paso.ok) throw errorDeRegla(paso.error);
    actual = paso.valor;
    await tx.certificado.update({ where: { id }, data: { estado: actual } });
    if (actual === 'por_vencer') recertificacion = await crearRecertificacion(tx, id, ahora);
    if (actual === 'vencido') await vencerMatricula(tx, c.matricula_id);
  }
  return {
    id,
    empresa_id: c.empresa_id,
    usuario_id: c.usuario_id,
    curso_id: c.curso.id,
    curso: c.curso.titulo,
    vence_en: c.vence_en,
    final: actual,
    recertificacion,
  };
}

async function bloquearMatricula(tx: TransaccionPrisma, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM matricula WHERE id = ${id}::uuid FOR UPDATE`;
}

/**
 * Cuándo aprobó (P-103, punto 2): el envío del último intento aprobado. Si la matrícula no tiene
 * intentos (p. ej. datos cargados a mano), su completado_en o, al final, su última actualización.
 */
async function momentoDeAprobacion(tx: TransaccionPrisma, id: string): Promise<Date | null> {
  const m = await tx.matricula.findUnique({
    where: { id },
    select: {
      estado: true,
      nota_final: true,
      completado_en: true,
      actualizado_en: true,
      intentos: {
        where: { aprobado: true, enviado_en: { not: null } },
        orderBy: { enviado_en: 'desc' },
        take: 1,
        select: { enviado_en: true },
      },
    },
  });
  if (m === null || (m.estado !== 'aprobado' && m.estado !== 'vencido') || m.nota_final === null) {
    return null;
  }
  return m.intentos[0]?.enviado_en ?? m.completado_en ?? m.actualizado_en;
}

const sumarDias = (fecha: Date, dias: number): Date =>
  new Date(fecha.getTime() + dias * 86_400_000);
