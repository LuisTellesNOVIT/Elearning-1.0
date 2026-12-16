import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  cambiosDeMiembros,
  type ComunidadParaMiembros,
  miembrosEsperados,
  type PersonaParaMiembros,
} from '@novit/reglas';

export interface ResumenMembresia {
  comunidades: number;
  agregados: number;
  quitados: number;
}

const VACIO: ResumenMembresia = { comunidades: 0, agregados: 0, quitados: 0 };

const sumar = (a: ResumenMembresia, b: ResumenMembresia): ResumenMembresia => ({
  comunidades: a.comunidades + b.comunidades,
  agregados: a.agregados + b.agregados,
  quitados: a.quitados + b.quitados,
});

/**
 * Membresía de las comunidades (RN-COM-09, decisiones #44 y #112, P-132 #253; T-33 #262). Calcula
 * los miembros con `miembrosEsperados` de @novit/reglas y deja miembro_comunidad igual a ese cálculo:
 * - la llaman el alta y la edición de usuarios (cambio de sede o de estado), la matrícula, la
 *   activación y la creación de una comunidad (HU-T09, HU-A02, HU-A05), con la transacción del cambio;
 * - el job diario de las 00:30 (P-159 #323) la corre para todas con el contexto del sistema.
 * Las comunidades cerradas de tema y las archivadas no se tocan. Quien se queda conserva su rol.
 * La transacción debe poder leer los usuarios y matrículas de la empresa (admin o sistema).
 */
@Injectable()
export class MembresiaComunidades {
  /** Sincroniza una comunidad. */
  async sincronizarComunidad(
    tx: TransaccionPrisma,
    comunidadId: string,
  ): Promise<ResumenMembresia> {
    const comunidad = await tx.comunidad.findUnique({
      where: { id: comunidadId },
      select: {
        id: true,
        empresa_id: true,
        tipo: true,
        abierta: true,
        estado: true,
        sede_id: true,
        curso_id: true,
      },
    });
    if (comunidad === null) return VACIO;
    const personas = await this.personas(tx, comunidad.empresa_id, comunidad.curso_id);
    return this.aplicar(tx, comunidad, personas);
  }

  /** Sincroniza las comunidades de la empresa de un usuario (cambió su sede, estado o matrícula). */
  async sincronizarUsuario(tx: TransaccionPrisma, usuarioId: string): Promise<ResumenMembresia> {
    const usuario = await tx.usuario.findUnique({
      where: { id: usuarioId },
      select: { empresa_id: true },
    });
    if (usuario?.empresa_id == null) return VACIO;
    return this.sincronizarEmpresa(tx, usuario.empresa_id);
  }

  /** Sincroniza todas las comunidades activas de una empresa. */
  async sincronizarEmpresa(tx: TransaccionPrisma, empresaId: string): Promise<ResumenMembresia> {
    const comunidades = await tx.comunidad.findMany({
      where: { empresa_id: empresaId, estado: 'activa' },
      select: {
        id: true,
        empresa_id: true,
        tipo: true,
        abierta: true,
        estado: true,
        sede_id: true,
        curso_id: true,
      },
      orderBy: { creado_en: 'asc' },
    });
    if (comunidades.length === 0) return VACIO;
    const personas = await this.personas(tx, empresaId, null);
    let resumen = VACIO;
    for (const c of comunidades) resumen = sumar(resumen, await this.aplicar(tx, c, personas));
    return resumen;
  }

  /** Usuarios de la empresa con lo que decide su membresía. Con `cursoId`, solo las matrículas de ese curso. */
  private async personas(
    tx: TransaccionPrisma,
    empresaId: string,
    cursoId: string | null,
  ): Promise<PersonaParaMiembros[]> {
    const filas = await tx.usuario.findMany({
      where: { empresa_id: empresaId, eliminado_en: null },
      select: {
        id: true,
        estado: true,
        sede_id: true,
        roles: { select: { rol: { select: { clave: true } } } },
        matriculas: {
          where: { estado: { not: 'cerrado' }, ...(cursoId === null ? {} : { curso_id: cursoId }) },
          select: { curso_id: true },
        },
      },
    });
    return filas.map((u) => ({
      id: u.id,
      estado: u.estado,
      sede_id: u.sede_id,
      es_admin_empresa: u.roles.some((r) => r.rol.clave === 'admin_empresa'),
      cursos: u.matriculas.map((m) => m.curso_id),
    }));
  }

  private async aplicar(
    tx: TransaccionPrisma,
    comunidad: ComunidadParaMiembros & { id: string },
    personas: readonly PersonaParaMiembros[],
  ): Promise<ResumenMembresia> {
    const esperados = miembrosEsperados(comunidad, personas);
    if (esperados === null) return VACIO;
    const actuales = await tx.miembroComunidad.findMany({
      where: { comunidad_id: comunidad.id },
      select: { usuario_id: true },
    });
    const { agregar, quitar } = cambiosDeMiembros(
      actuales.map((m) => m.usuario_id),
      esperados,
    );
    if (agregar.length > 0) {
      await tx.miembroComunidad.createMany({
        data: agregar.map((usuario_id) => ({ comunidad_id: comunidad.id, usuario_id })),
        skipDuplicates: true,
      });
    }
    if (quitar.length > 0) {
      await tx.miembroComunidad.deleteMany({
        where: { comunidad_id: comunidad.id, usuario_id: { in: quitar } },
      });
    }
    return { comunidades: 1, agregados: agregar.length, quitados: quitar.length };
  }
}
