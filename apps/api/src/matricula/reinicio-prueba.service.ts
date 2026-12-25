import { Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import { conflicto, esViolacionUnica } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { MatriculaService } from './matricula.service.js';

/** Acción de registro_auditoria (RN-SEG-12). */
export const ACCION_REINICIO_PRUEBA = 'matricula.reinicio_prueba';

/** RN-PRO-11: nunca en producción. */
export const permiteReinicioPrueba = (config: Pick<Configuracion, 'APP_ENTORNO'>): boolean =>
  config.APP_ENTORNO !== 'produccion';

/**
 * «Volver a empezar (solo pruebas)» (RN-PRO-11, T-151 #586, NOVIT 25/12/2026): el trabajador repite
 * un curso desde cero sin esperar la recertificación ni las 24 horas entre intentos.
 *
 * No borra nada: cierra sus matrículas del curso, revoca los certificados de esas matrículas y abre
 * una matrícula nueva. No avisa por correo.
 */
@Injectable()
export class ReinicioPruebaService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async reiniciar(alcance: AlcanceSolicitud, cursoId: string): Promise<{ id: string }> {
    const empresaId = alcance.empresa_id;
    if (!permiteReinicioPrueba(this.config) || empresaId === null) throw noEncontrado();
    try {
      return await this.bd.conAlcance(alcance, async (tx) => {
        const curso = await tx.curso.findFirst({
          where: { id: cursoId, eliminado_en: null, estado: 'publicado' },
          select: {
            id: true,
            empresa_id: true,
            version: true,
            evaluacion: { select: { nota_minima: true } },
          },
        });
        if (curso === null || (curso.empresa_id !== null && curso.empresa_id !== empresaId)) {
          throw noEncontrado();
        }
        // Solo lo propio (RN-SEG-08). Bloquea las filas: dos pulsaciones no abren dos matrículas.
        await tx.$queryRaw`
          SELECT id FROM matricula
          WHERE usuario_id = ${alcance.usuario_id}::uuid AND curso_id = ${curso.id}::uuid
          FOR UPDATE`;
        const anteriores = await tx.matricula.findMany({
          where: {
            usuario_id: alcance.usuario_id,
            empresa_id: empresaId,
            curso_id: curso.id,
            estado: { not: 'cerrado' },
          },
          orderBy: { creado_en: 'desc' },
          select: { id: true, origen: true, estado: true, fecha_limite: true },
        });
        const ultima = anteriores[0];
        if (ultima === undefined) throw noEncontrado();
        const ids = anteriores.map((m) => m.id);

        await tx.intento.updateMany({
          where: { matricula_id: { in: ids }, estado: 'en_curso' },
          data: { estado: 'anulado' },
        });
        await tx.certificado.updateMany({
          where: { matricula_id: { in: ids }, estado: { in: ['vigente', 'por_vencer'] } },
          data: { estado: 'revocado' },
        });
        await tx.matricula.updateMany({ where: { id: { in: ids } }, data: { estado: 'cerrado' } });
        const nueva = await MatriculaService.crearEnTransaccion(tx, {
          curso,
          usuario_id: alcance.usuario_id,
          empresa_id: empresaId,
          // El origen recertificacion exige su certificado anterior (RN-CER-05).
          origen: ultima.origen === 'recertificacion' ? 'admin' : ultima.origen,
          fecha_limite: ultima.fecha_limite,
        });
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: empresaId,
          accion: ACCION_REINICIO_PRUEBA,
          entidad: 'matricula',
          entidad_id: nueva.id,
          antes: { matriculas: anteriores.map((m) => ({ id: m.id, estado: m.estado })) },
          despues: { estado: 'no_iniciado' },
        });
        return nueva;
      });
    } catch (error) {
      if (esViolacionUnica(error)) {
        throw conflicto('El curso ya se reinició. Actualiza la página.');
      }
      throw error;
    }
  }
}
