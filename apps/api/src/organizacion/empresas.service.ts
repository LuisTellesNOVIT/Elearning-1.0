import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type ConfiguracionEmpresa,
  validarConfiguracionEmpresa,
  validarLogoContenido,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { errorDeRegla, errorValidacion } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import { exigirEnAlcance, noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ClientesService } from './clientes.service.js';
import type {
  ConfigurarEmpresaDto,
  EmpresaConfiguracionRespuesta,
  EmpresaDetalleRespuesta,
} from './empresas.dto.js';
import { TIEMPO_LECTURA_REPORTES_MS } from '../reportes/tablero.service.js';
import { prefijoLogo, urlLogoEmpresa } from './logo-empresa.js';

const SELECCION = {
  id: true,
  aseguradora_id: true,
  razon_social: true,
  ruc: true,
  rubro: true,
  estado: true,
  nombre_portal: true,
  logo_url: true,
  nota_minima: true,
  vigencia_certificado_meses: true,
  alerta_vencimiento_dias: true,
  origen: true,
  creado_en: true,
} as const;

interface FilaEmpresa {
  id: string;
  aseguradora_id: string;
  razon_social: string;
  ruc: string | null;
  rubro: string | null;
  estado: string;
  nombre_portal: string | null;
  logo_url: string | null;
  nota_minima: { toString(): string };
  vigencia_certificado_meses: number;
  alerta_vencimiento_dias: number;
  origen: string;
  creado_en: Date;
}

/** Lo que audita un cambio: los parámetros, el nombre y la clave del logo. */
type Auditable = ConfiguracionEmpresa & { logo_url: string | null };

/**
 * Personalización de la empresa (HU-A13, #83; 07 §2): GET y PATCH /empresas/{id}.
 *
 * - RN-ORG-06: nota mínima 11.0–20.0, vigencia 6–36 meses y alerta 7–90 días (422). La nota se copia
 *   en cada matrícula al crearla (RN-EVA-04, decisión #21) y la alerta la usa el job de por vencer
 *   (decisión #26): un cambio vale para lo que viene.
 * - RN-ORG-07: la empresa solo cambia su logo y el nombre visible de su portal; los colores, el logo
 *   y el nombre de la aseguradora no están en el DTO (422 «Este campo no está permitido.»).
 * - Quién (decisión #58, `empresa.configurar`): admin_empresa su empresa, admin_aseguradora las de
 *   su aseguradora y superadmin todas. Otra empresa responde 404 (decisión #9). Queda auditado.
 *
 * Los indicadores de cumplimiento del detalle son de HU-S01 (#90): ClientesService.detalle.
 */
@Injectable()
export class EmpresasService {
  private readonly registro = new Logger(EmpresasService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    private readonly clientes: ClientesService,
  ) {}

  /**
   * GET /empresas/{id}: datos y configuración, con la URL firmada del logo, y el detalle de
   * «Clientes» (HU-S01 #90, P-136 #257, P-156 #320): indicadores, admins, póliza vigente y si se
   * puede «Nombrar admin».
   */
  async leer(alcance: AlcanceSolicitud, id: string): Promise<EmpresaDetalleRespuesta> {
    const { fila, detalle } = await this.bd.conAlcance(
      alcance,
      async (tx) => {
        const f = await this.buscar(tx, alcance, id);
        return { fila: f, detalle: await this.clientes.detalle(tx, alcance, f) };
      },
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
    return Object.assign(await this.respuesta(fila), detalle);
  }

  /** PATCH /empresas/{id}: RN-ORG-06 y RN-ORG-07. Si un campo falla no cambia ninguno. */
  async configurar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ConfigurarEmpresaDto,
    ip: string | null,
  ): Promise<EmpresaConfiguracionRespuesta> {
    const fila = await this.bd.conAlcance(alcance, async (tx) => {
      const empresa = await this.buscar(tx, alcance, id);
      const r = validarConfiguracionEmpresa(dto);
      if (!r.ok) {
        throw new ErrorApi(
          'VALIDACION',
          'Hay campos inválidos.',
          HttpStatus.UNPROCESSABLE_ENTITY,
          r.errores.map((e) => ({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje })),
        );
      }
      const cambios: Partial<Auditable> = { ...r.cambios };
      if (dto.logo_recurso_id !== undefined) {
        cambios.logo_url =
          dto.logo_recurso_id === null
            ? null
            : await this.claveDelLogo(tx, id, dto.logo_recurso_id);
      }
      const antes = auditable(empresa);
      const cambiados = (Object.keys(cambios) as (keyof Auditable)[]).filter(
        (campo) => cambios[campo] !== antes[campo],
      );
      if (cambiados.length === 0) return empresa;

      const actualizada = await tx.empresa.update({
        where: { id },
        data: Object.fromEntries(cambiados.map((c) => [c, cambios[c]])),
        select: SELECCION,
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: id,
        accion: 'empresa.configurar',
        entidad: 'empresa',
        entidad_id: id,
        antes: Object.fromEntries(cambiados.map((c) => [c, antes[c]])),
        despues: Object.fromEntries(cambiados.map((c) => [c, cambios[c]])),
        ip,
      });
      return actualizada;
    });
    return this.respuesta(fila);
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  /** La empresa existe, no está dada de baja y está en el alcance; si no, 404 (decisión #9). */
  private async buscar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<FilaEmpresa> {
    const fila = await tx.empresa.findFirst({
      where: { id, eliminado_en: null },
      select: SELECCION,
    });
    if (fila === null) throw noEncontrado();
    return exigirEnAlcance(alcance, { ...fila, empresa_id: fila.id });
  }

  /**
   * RN-ORG-07 (P-117): el recurso es un logo de esta empresa ya subido y su contenido cumple (tipo
   * real, peso y dimensiones). Devuelve la clave del archivo, que es lo que se guarda.
   */
  private async claveDelLogo(
    tx: TransaccionPrisma,
    empresaId: string,
    recursoId: string,
  ): Promise<string> {
    const campo = 'logo_recurso_id';
    const recurso = await tx.recurso.findFirst({
      where: {
        id: recursoId,
        empresa_id: empresaId,
        s3_key: { startsWith: prefijoLogo(empresaId) },
      },
      select: { s3_key: true, mime: true },
    });
    if (recurso === null) throw noEncontrado();
    const contenido = await this.almacen.leer(recurso.s3_key);
    if (contenido === null) {
      throw errorValidacion([
        { campo, codigo: 'RN-ORG-07', mensaje: 'El archivo aún no se subió. Vuelve a intentarlo.' },
      ]);
    }
    const r = validarLogoContenido(contenido, recurso.mime);
    if (!r.ok) throw errorDeRegla(r.error, campo);
    return recurso.s3_key;
  }

  private async respuesta(f: FilaEmpresa): Promise<EmpresaConfiguracionRespuesta> {
    const nombre = f.nombre_portal?.trim() ?? '';
    return {
      id: f.id,
      aseguradora_id: f.aseguradora_id,
      razon_social: f.razon_social,
      ruc: f.ruc,
      rubro: f.rubro,
      estado: f.estado,
      nombre_portal: f.nombre_portal,
      nombre_visible: nombre === '' ? f.razon_social : nombre,
      logo_url: await urlLogoEmpresa(this.almacen, f.logo_url, this.registro),
      nota_minima: Number(f.nota_minima.toString()),
      vigencia_certificado_meses: f.vigencia_certificado_meses,
      alerta_vencimiento_dias: f.alerta_vencimiento_dias,
    };
  }
}

function auditable(f: FilaEmpresa): Auditable {
  return {
    nota_minima: Number(f.nota_minima.toString()),
    vigencia_certificado_meses: f.vigencia_certificado_meses,
    alerta_vencimiento_dias: f.alerta_vencimiento_dias,
    nombre_portal: f.nombre_portal,
    logo_url: f.logo_url,
  };
}
