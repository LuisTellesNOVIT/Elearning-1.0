import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type ContextoRls, registrarAuditoria } from '@novit/db';
import {
  claveNombre,
  esTipoDocumento,
  MENSAJE_DOCUMENTO_DUPLICADO,
  type TipoDocumento,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { empresaDestino, exigirEmpresa } from '../comun/empresa-destino.js';
import { ErrorApi } from '../comun/error-api.js';
import { errorValidacion } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { AvisosPorHecho } from '../notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { exigirEnAlcance, noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { validarAlta } from './alta.js';
import {
  type FilaPlantilla,
  generarLibroUsuarios,
  leerPlantilla,
  MENSAJE_NO_ES_PLANTILLA,
  valoresDeFila,
} from './plantilla-usuarios.js';
import { UsuariosService } from './usuarios.service.js';

export const TEMA_IMPORTACION = 'usuarios-importacion';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Mensajes por fila que la especificación no fija (pregunta funcional de HU-A02, #60). */
export const MENSAJES_FILA = {
  tipo: 'Escribe DNI, CE o Pasaporte.',
  sede: 'La sede no existe en la empresa.',
  area: 'El área no existe en la empresa.',
  puesto: 'El puesto no existe en la empresa.',
  whatsapp: 'Escribe Sí o No.',
  repetidoEnArchivo: 'El documento se repite en el archivo.',
  correoRepetidoEnArchivo: 'El correo se repite en el archivo.',
} as const;

/** Columna de la plantilla de cada campo, para el motivo del Excel de errores. */
const COLUMNA_DE: Record<string, string> = {
  tipo_documento: 'Tipo de documento',
  nro_documento: 'Número de documento',
  nombres: 'Nombres',
  apellido_paterno: 'Apellido paterno',
  apellido_materno: 'Apellido materno',
  celular: 'Celular',
  email: 'Correo',
  correo: 'Correo',
  sede: 'Sede',
  area: 'Área',
  puesto: 'Puesto',
  acepta_whatsapp: 'Acepta WhatsApp',
  roles: 'Rol',
};

export interface ErrorFila {
  campo: string;
  mensaje: string;
}

export interface ResultadoFila {
  fila: number;
  estado: 'creado' | 'error';
  usuario_id?: string;
  errores: ErrorFila[];
}

/** Estados de la importación; mismos valores que `importacion_estado` (05). */
export type EstadoImportacion = 'validando' | 'importada' | 'fallida';

export interface ResultadoImportacion {
  id: string;
  empresa_id: string;
  emitido_por: string;
  archivo: string;
  estado: EstadoImportacion;
  creado_en: string;
  terminado_en: string | null;
  total_filas: number;
  creados: number;
  con_error: number;
  filas: ResultadoFila[];
  archivo_errores: string | null;
}

interface CargaImportacion {
  id: string;
  ip: string | null;
}

/**
 * Importación masiva de usuarios por Excel (RN-USR-07, decisión #11). El archivo se valida al subirlo
 * (plantilla oficial, hasta 5,000 filas) y las filas se procesan en cola con las mismas validaciones
 * que el alta individual; las filas con error no se importan y se descargan en un Excel de errores.
 *
 * La especificación no define una tabla para estas importaciones (solo `importacion_banco`): el
 * archivo, el resultado por fila y el Excel de errores se guardan en el almacenamiento privado de
 * archivos (pregunta funcional de HU-A02, #60).
 */
@Injectable()
export class ImportacionesService implements OnModuleInit {
  private readonly logger = new Logger(ImportacionesService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly usuarios: UsuariosService,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly avisos: AvisosPorHecho,
  ) {}

  /** En Vercel el consumidor del tema (servicio `cola-usuarios-importacion`, #141) llama a este procesador. */
  onModuleInit(): void {
    this.colas.registrarProcesador<CargaImportacion>(TEMA_IMPORTACION, (carga) =>
      this.procesar(carga),
    );
  }

  async iniciar(
    alcance: AlcanceSolicitud,
    archivo: { originalname: string; buffer: Buffer } | undefined,
    empresaPedida: string | undefined,
    ip: string | null,
  ): Promise<ResultadoImportacion> {
    const empresaId = empresaDestino(alcance, empresaPedida);
    await this.bd.conAlcance(alcance, (tx) => exigirEmpresa(tx, empresaId));
    if (archivo === undefined || !archivo.originalname.toLowerCase().endsWith('.xlsx')) {
      throw errorValidacion([
        { campo: 'archivo', codigo: 'RN-USR-07', mensaje: MENSAJE_NO_ES_PLANTILLA },
      ]);
    }
    const lectura = await leerPlantilla(archivo.buffer);
    if (!lectura.ok) {
      throw errorValidacion([{ campo: 'archivo', codigo: 'RN-USR-07', mensaje: lectura.mensaje }]);
    }
    const id = randomUUID();
    const resultado: ResultadoImportacion = {
      id,
      empresa_id: empresaId,
      emitido_por: alcance.usuario_id,
      archivo: archivo.originalname.slice(0, 200),
      estado: 'validando',
      creado_en: new Date().toISOString(),
      terminado_en: null,
      total_filas: lectura.filas.length,
      creados: 0,
      con_error: 0,
      filas: [],
      archivo_errores: null,
    };
    await this.archivos.guardar(claveArchivo(id), archivo.buffer, XLSX);
    await this.guardar(resultado);
    try {
      await this.colas.encolar(TEMA_IMPORTACION, { id, ip } satisfies CargaImportacion, {
        claveIdempotencia: id,
      });
    } catch (error) {
      // #141: sin trabajo en cola la importación quedaría «validando» para siempre. Se borra lo
      // guardado y el admin recibe el error para volver a subir el archivo.
      await this.descartar(id);
      throw error;
    }
    return resultado;
  }

  async obtener(
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<ResultadoImportacion & { url_errores: string | null }> {
    const resultado = await this.leer(id);
    if (resultado === null) throw noEncontrado();
    const empresa = await this.bd.conSistema((tx) =>
      tx.empresa.findFirst({
        where: { id: resultado.empresa_id },
        select: { aseguradora_id: true },
      }),
    );
    exigirEnAlcance(alcance, {
      empresa_id: resultado.empresa_id,
      aseguradora_id: empresa?.aseguradora_id ?? null,
    });
    const url_errores =
      resultado.archivo_errores === null
        ? null
        : await this.archivos.urlFirmada(resultado.archivo_errores);
    return { ...resultado, url_errores };
  }

  /** Procesa las filas en cola (JOB). Cada fila se guarda en su propia transacción. */
  async procesar({ id, ip }: CargaImportacion): Promise<void> {
    const resultado = await this.leer(id);
    if (resultado?.estado !== 'validando') return;
    try {
      await this.procesarFilas(resultado, ip);
    } catch (error) {
      this.logger.error(
        `La importación ${id} falló.`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.guardar({
        ...resultado,
        estado: 'fallida',
        terminado_en: new Date().toISOString(),
      });
      // T-143 (#575): que quien subió el archivo se entere aunque haya cerrado la pantalla.
      await this.avisos.importacionFallida({
        importacion_id: id,
        usuario_id: resultado.emitido_por,
        archivo: resultado.archivo,
      });
    }
  }

  private async procesarFilas(resultado: ResultadoImportacion, ip: string | null): Promise<void> {
    const contenido = await this.archivos.leer(claveArchivo(resultado.id));
    const lectura = contenido === null ? null : await leerPlantilla(contenido);
    if (lectura === null || !lectura.ok)
      throw new Error('El archivo de la importación no se puede leer.');

    const empresaId = resultado.empresa_id;
    const contexto: ContextoRls = { nivel: 'empresa', empresaId, usuarioId: resultado.emitido_por };
    const catalogo = await this.bd.conContexto(contexto, async (tx) => {
      const sedes = await tx.sede.findMany({
        where: { empresa_id: empresaId, eliminado_en: null },
        select: { id: true, nombre: true },
      });
      const areas = await tx.area.findMany({
        where: { empresa_id: empresaId },
        select: { id: true, nombre: true },
      });
      const puestos = await tx.puesto.findMany({
        where: { empresa_id: empresaId },
        select: { id: true, nombre: true, nivel: true },
      });
      return {
        sedes: new Map(sedes.map((s) => [claveNombre(s.nombre), s.id])),
        areas: new Map(areas.map((a) => [claveNombre(a.nombre), a.id])),
        puestos: new Map(puestos.map((p) => [claveNombre(p.nombre), { id: p.id, nivel: p.nivel }])),
      };
    });

    const documentosVistos = new Set<string>();
    const correosVistos = new Set<string>();
    const filas: ResultadoFila[] = [];
    const conError: { fila: FilaPlantilla; errores: ErrorFila[] }[] = [];

    for (const fila of lectura.filas) {
      const errores: ErrorFila[] = [];
      const tipo = tipoDocumento(fila.tipo_documento);
      if (tipo === null) errores.push({ campo: 'tipo_documento', mensaje: MENSAJES_FILA.tipo });
      const sedeId = catalogo.sedes.get(claveNombre(fila.sede));
      if (sedeId === undefined) errores.push({ campo: 'sede', mensaje: MENSAJES_FILA.sede });
      const areaId =
        fila.area === '' ? null : (catalogo.areas.get(claveNombre(fila.area)) ?? undefined);
      if (areaId === undefined) errores.push({ campo: 'area', mensaje: MENSAJES_FILA.area });
      const puesto = catalogo.puestos.get(claveNombre(fila.puesto));
      if (puesto === undefined) errores.push({ campo: 'puesto', mensaje: MENSAJES_FILA.puesto });
      const whatsapp = siNo(fila.acepta_whatsapp);
      if (whatsapp === null)
        errores.push({ campo: 'acepta_whatsapp', mensaje: MENSAJES_FILA.whatsapp });

      // RN-USR-07: mismas validaciones que el alta individual. Todos entran como trabajador.
      const v = validarAlta(
        {
          tipo_documento: tipo ?? 'dni',
          nro_documento: fila.nro_documento,
          nombres: fila.nombres,
          apellido_paterno: fila.apellido_paterno,
          apellido_materno: fila.apellido_materno,
          email: fila.correo,
          celular: fila.celular,
          acepta_whatsapp: whatsapp === true,
          roles: [{ clave: 'trabajador' }],
        },
        puesto?.nivel ?? null,
      );
      for (const e of v.errores) {
        if (tipo === null && e.campo === 'nro_documento') continue;
        errores.push({ campo: e.campo === 'email' ? 'correo' : e.campo, mensaje: e.mensaje });
      }

      if (errores.length === 0 && v.datos !== null) {
        const claveDoc = `${v.datos.tipo_documento}:${v.datos.nro_documento}`;
        if (documentosVistos.has(claveDoc)) {
          errores.push({ campo: 'nro_documento', mensaje: MENSAJES_FILA.repetidoEnArchivo });
        } else if (v.datos.email !== null && correosVistos.has(v.datos.email)) {
          errores.push({ campo: 'correo', mensaje: MENSAJES_FILA.correoRepetidoEnArchivo });
        }
        documentosVistos.add(claveDoc);
        if (v.datos.email !== null) correosVistos.add(v.datos.email);
      }

      if (
        errores.length > 0 ||
        v.datos === null ||
        sedeId === undefined ||
        puesto === undefined ||
        areaId === undefined
      ) {
        filas.push({ fila: fila.fila, estado: 'error', errores });
        conError.push({ fila, errores });
        continue;
      }

      try {
        const preparada = {
          datos: v.datos,
          sede_id: sedeId,
          area_id: areaId,
          puesto_id: puesto.id,
        };
        // Con correo, la invitación se encola tras confirmar el alta; si falla, el alta se deshace (#141, #149).
        const { usuarioId } = await this.usuarios.insertarAlta(
          contexto,
          empresaId,
          preparada,
          resultado.emitido_por,
          'importacion',
          ip,
        );
        filas.push({ fila: fila.fila, estado: 'creado', usuario_id: usuarioId, errores: [] });
      } catch (error) {
        if (!(error instanceof ErrorApi)) throw error;
        const campo = error.message === MENSAJE_DOCUMENTO_DUPLICADO ? 'nro_documento' : 'correo';
        const e = [{ campo, mensaje: error.message }];
        filas.push({ fila: fila.fila, estado: 'error', errores: e });
        conError.push({ fila, errores: e });
      }
    }

    let archivoErrores: string | null = null;
    if (conError.length > 0) {
      archivoErrores = claveErrores(resultado.id);
      const libro = await generarLibroUsuarios(
        conError.map((c) => valoresDeFila(c.fila)),
        {
          titulos: ['Fila', 'Motivo'],
          valores: conError.map((c) => [String(c.fila.fila), motivo(c.errores)]),
        },
      );
      await this.archivos.guardar(archivoErrores, libro, XLSX);
    }
    const final: ResultadoImportacion = {
      ...resultado,
      estado: 'importada',
      terminado_en: new Date().toISOString(),
      creados: filas.filter((f) => f.estado === 'creado').length,
      con_error: conError.length,
      filas,
      archivo_errores: archivoErrores,
    };
    // RN-SEG-12: las importaciones quedan auditadas.
    await this.bd.conContexto(contexto, (tx) =>
      registrarAuditoria(tx, {
        usuario_id: resultado.emitido_por,
        empresa_id: empresaId,
        accion: 'usuario.importar',
        entidad: 'importacion_usuarios',
        entidad_id: resultado.id,
        despues: {
          archivo: resultado.archivo,
          total_filas: final.total_filas,
          creados: final.creados,
          con_error: final.con_error,
        },
        ip,
      }),
    );
    await this.guardar(final);
    // T-135 (#562): «Tu importación terminó», a quien subió el archivo.
    await this.avisos.importacionTerminada({
      importacion_id: resultado.id,
      usuario_id: resultado.emitido_por,
      correctos: final.creados,
      errores: final.con_error,
    });
  }

  /** Compensación de `iniciar`: borra el archivo y el resultado de una importación no encolada. */
  private async descartar(id: string): Promise<void> {
    for (const clave of [claveResultado(id), claveArchivo(id)]) {
      try {
        await this.archivos.eliminar(clave);
      } catch (error) {
        this.logger.error(
          `No se pudo borrar ${clave} de la importación ${id} no encolada.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async guardar(resultado: ResultadoImportacion): Promise<void> {
    await this.archivos.guardar(
      claveResultado(resultado.id),
      Buffer.from(JSON.stringify(resultado), 'utf8'),
      'application/json',
    );
  }

  private async leer(id: string): Promise<ResultadoImportacion | null> {
    const contenido = await this.archivos.leer(claveResultado(id));
    return contenido === null
      ? null
      : (JSON.parse(contenido.toString('utf8')) as ResultadoImportacion);
  }
}

const base = (id: string) => `importaciones-usuarios/${id}`;
const claveArchivo = (id: string) => `${base(id)}/archivo.xlsx`;
const claveResultado = (id: string) => `${base(id)}/resultado.json`;
const claveErrores = (id: string) => `${base(id)}/errores.xlsx`;

export function tipoDocumento(texto: string): TipoDocumento | null {
  const t = claveNombre(texto).replace(/[^a-z]/g, '');
  const equivalentes: Record<string, TipoDocumento> = {
    dni: 'dni',
    ce: 'ce',
    carnedeextranjeria: 'ce',
    pasaporte: 'pasaporte',
  };
  const tipo = equivalentes[t];
  return tipo !== undefined && esTipoDocumento(tipo) ? tipo : null;
}

function siNo(texto: string): boolean | null {
  const t = claveNombre(texto);
  if (t === '' || t === 'no') return false;
  if (t === 'si') return true;
  return null;
}

function motivo(errores: readonly ErrorFila[]): string {
  return errores.map((e) => `${COLUMNA_DE[e.campo] ?? e.campo}: ${e.mensaje}`).join(' · ');
}
