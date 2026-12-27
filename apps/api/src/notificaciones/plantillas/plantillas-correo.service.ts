import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  asegurarAutomatizacionesBase,
  JSON_NULO,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  type AjustePlataforma,
  armarMuestraCorreo,
  marcaPorClave,
  textoDeMarca,
  type CambiosTexto,
  type ConfigCorreo,
  configDelCorreo,
  configParaGuardar,
  correoActivo,
  duenoDelAjuste,
  ejemploCorreo,
  eventoDelCorreo,
  type EventoAutomatizacion,
  MENSAJES_PLANTILLA,
  normalizarTextos,
  type PlantillaCorreo,
  plantillaCorreo,
  plantillasVisibles,
  puedeConPlantilla,
  textoDelCorreo,
  type TipoAseguradora,
  validarConfigCorreo,
  validarTextosCorreo,
  variablesDePlantilla,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { conflicto, errorValidacion } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { enmascararCorreo } from '../../infraestructura/correo/correo-destino-pruebas.js';
import {
  type ModoPruebas,
  resolverModoPruebas,
  sePuedeApagar,
} from '../../infraestructura/correo/modo-pruebas.js';
import {
  SERVICIO_CORREO,
  type ServicioCorreo,
} from '../../infraestructura/correo/servicio-correo.js';
import { noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { CanalesPlataforma } from '../canales-plataforma.js';
import { REMITENTE_ADMINISTRACION } from '../reglas-envio.js';
import {
  type AjustePropio,
  ajustesDePlataforma,
  ajustesPropios,
  automatizacionesVigentes,
} from './momento-correo.js';
import type {
  ActualizarModoPruebasDto,
  ActualizarPlantillaCorreoDto,
  ActualizarRolPlantillasDto,
  HistorialPlantillasRespuesta,
  ListaPlantillasCorreoRespuesta,
  ModoPruebasRespuesta,
  PlantillaCorreoRespuesta,
  PruebaPlantillaRespuesta,
} from './plantillas-correo.dto.js';
import { marcaDeEmpresa } from '../../marcas/marca-documento.js';

/** Acciones de registro_auditoria: el historial son las que empiezan así. */
const PREFIJO_ACCION = 'plantilla_correo.';
/** GET /plantillas-correo/historial: los últimos cambios. */
const MAXIMO_HISTORIAL = 50;

/** De quién son los cambios de quien edita: NOVIT (plataforma), su aseguradora o su empresa. */
type Ambito =
  { dueno: 'plataforma' } | { dueno: 'empresa'; id: string } | { dueno: 'aseguradora'; id: string };

interface CambiosMomento {
  activa?: boolean;
  config?: ConfigCorreo;
}

/**
 * Plantillas de correo por rol (T-135 #562; 07 §12; RN-NOT-08, RN-NOT-09 y RN-NOT-10).
 *
 * - `plantilla.gestionar`: NOVIT ve las 57 y edita el texto; el admin de aseguradora y el de empresa
 *   ven las de sus roles y las activan o configuran solo en su alcance (el RLS lo respalda).
 * - En los correos de automatización de una empresa, el estado y los días son los de su automatización
 *   (HU-A08): las dos pantallas muestran lo mismo.
 * - Todo cambio queda en registro_auditoria.
 */
@Injectable()
export class PlantillasCorreoService {
  private readonly logger = new Logger(PlantillasCorreoService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(SERVICIO_CORREO) private readonly correo: ServicioCorreo,
    private readonly canales: CanalesPlataforma,
  ) {}

  /** GET /plantillas-correo. */
  async listar(alcance: AlcanceSolicitud): Promise<ListaPlantillasCorreoRespuesta> {
    const modo = await this.modoPruebas();
    const tipo = await this.tipoDe(alcance);
    const plantillas = await this.bd.conAlcance(alcance, (tx) =>
      leer(tx, alcance, plantillasVisibles(alcance.alcance, tipo)),
    );
    return { modo_pruebas: this.respuestaModo(alcance, modo), plantillas };
  }

  /** T-172 (#625): en un plan de salud no salen las plantillas del SCTR. NOVIT las ve todas. */
  private async tipoDe(alcance: AlcanceSolicitud): Promise<TipoAseguradora> {
    if (alcance.alcance === 'todo') return alcance.marca?.tipo ?? 'seguros';
    const de = alcance.empresa_id ?? alcance.aseguradora_id;
    if (de === null) return 'seguros';
    const a = await this.bd.conSistema((tx) =>
      tx.aseguradora.findFirst({
        where: alcance.empresa_id === null ? { id: de } : { empresas: { some: { id: de } } },
        select: { tipo: true },
      }),
    );
    return a?.tipo ?? 'seguros';
  }

  /** PATCH /plantillas-correo/{clave}. */
  async actualizar(
    alcance: AlcanceSolicitud,
    clave: string,
    dto: ActualizarPlantillaCorreoDto,
    ip: string | null,
  ): Promise<PlantillaCorreoRespuesta> {
    const p = visible(alcance, clave, await this.tipoDe(alcance));
    const puede = puedeConPlantilla(p, alcance.alcance);
    const textos = normalizarTextos({
      ...(dto.asunto != null ? { asunto: dto.asunto } : {}),
      ...(dto.mensaje != null ? { mensaje: dto.mensaje } : {}),
      ...(dto.boton != null ? { boton: dto.boton } : {}),
    });
    const conTextos = Object.keys(textos).length > 0;
    if (!conTextos && dto.activa == null && dto.config == null) {
      throw invalido('activa', MENSAJES_PLANTILLA.sinCambios);
    }
    if (conTextos && !puede.editar_texto) throw sinPermiso();
    if (dto.activa === false && p.fija) throw conflicto(MENSAJES_PLANTILLA.fija);
    if (dto.activa != null && !p.fija && !puede.activar) throw sinPermiso();
    const errores = validarTextosCorreo(p, textos);
    if (errores.length > 0) {
      throw errorValidacion(errores.map((e) => ({ ...e, codigo: 'RN-NOT-08' })));
    }
    const momento: CambiosMomento = {
      // Una fija ya sale siempre: activarla no guarda nada.
      ...(dto.activa != null && !p.fija ? { activa: dto.activa } : {}),
    };
    if (dto.config != null) {
      if (!puede.configurar) {
        if (puedeConPlantilla(p, 'todo').configurar) throw sinPermiso();
        throw invalido('config', MENSAJES_PLANTILLA.sinMomento, 'RN-NOT-09');
      }
      const r = validarConfigCorreo(p, dto.config);
      if (!r.ok) throw invalido('config', r.mensaje, 'RN-NOT-09');
      momento.config = r.config;
    }
    return this.bd.conAlcance(alcance, async (tx) => {
      await this.guardar(tx, alcance, p, textos, momento, ip);
      return unica(await leer(tx, alcance, [p]));
    });
  }

  /** PATCH /plantillas-correo: activa o desactiva los correos de un rol. */
  async actualizarRol(
    alcance: AlcanceSolicitud,
    dto: ActualizarRolPlantillasDto,
    ip: string | null,
  ): Promise<ListaPlantillasCorreoRespuesta> {
    const delRol = plantillasVisibles(alcance.alcance, await this.tipoDe(alcance)).filter(
      (p) => p.rol === dto.rol,
    );
    if (delRol.length === 0) throw sinPermiso();
    const suyas = delRol.filter((p) => puedeConPlantilla(p, alcance.alcance).activar);
    if (suyas.length === 0) throw conflicto(MENSAJES_PLANTILLA.fija);
    await this.bd.conAlcance(alcance, async (tx) => {
      // Lo que NOVIT apagó sigue apagado: se salta, no detiene a las demás.
      const plataforma = await ajustesDePlataforma(tx);
      for (const p of suyas) {
        if (alcance.alcance !== 'todo' && plataforma.get(p.clave)?.activa === false) continue;
        await this.guardar(tx, alcance, p, {}, { activa: dto.activa }, ip);
      }
    });
    return this.listar(alcance);
  }

  /** POST /plantillas-correo/{clave}/restablecer: texto y momento originales de la plataforma. */
  async restablecer(
    alcance: AlcanceSolicitud,
    clave: string,
    ip: string | null,
  ): Promise<PlantillaCorreoRespuesta> {
    exigirNovit(alcance);
    const p = visible(alcance, clave, await this.tipoDe(alcance));
    return this.bd.conAlcance(alcance, async (tx) => {
      const plantillaId = await idDePlantilla(tx, p);
      const fila = await filaDe(tx, plantillaId, { dueno: 'plataforma' });
      if (fila !== null) {
        const antes = auditable(fila);
        if (Object.entries(antes).some(([k, v]) => k !== 'activa' && v !== null)) {
          await tx.plantillaAjuste.update({
            where: { id: fila.id },
            data: {
              asunto: null,
              mensaje: null,
              boton: null,
              config: JSON_NULO,
              actualizado_por: alcance.usuario_id,
            },
          });
          await this.auditar(tx, alcance, p, plantillaId, 'restablecer', ip, antes, {
            asunto: null,
            mensaje: null,
            boton: null,
            config: null,
          });
        }
      }
      return unica(await leer(tx, alcance, [p]));
    });
  }

  /**
   * POST /plantillas-correo/{clave}/prueba: el correo con los datos de ejemplo. Se envía a quien lo
   * pide; con el modo de pruebas encendido, SERVICIO_CORREO lo lleva al buzón de pruebas (RN-NOT-10).
   */
  async probar(
    alcance: AlcanceSolicitud,
    clave: string,
    ip: string | null,
  ): Promise<PruebaPlantillaRespuesta> {
    const p = visible(alcance, clave, await this.tipoDe(alcance));
    const modo = await this.modoPruebas();
    const { email, ajuste, estado, marca } = await this.bd.conSistema(async (tx) => ({
      email:
        (
          await tx.usuario.findUnique({
            where: { id: alcance.usuario_id },
            select: { email: true },
          })
        )?.email ?? null,
      ajuste: (await ajustesDePlataforma(tx, [p.clave])).get(p.clave) ?? null,
      marca: await marcaDelAlcance(tx, alcance),
      estado: await this.canales.correo(tx),
    }));
    if (email === null) {
      throw conflicto('Tu cuenta no tiene un correo para recibir la prueba.');
    }
    try {
      await this.correo.enviar({
        para: [email],
        de:
          estado.remitenteAdministrador === null
            ? textoDeMarca(REMITENTE_ADMINISTRACION, marcaPorClave(marca))
            : `${marcaPorClave(marca).nombrePortal} <${estado.remitenteAdministrador}>`,
        ...armarMuestraCorreo(p, ajuste, this.config.WEB_ORIGEN, marca),
        ...(estado.credencial !== undefined ? { credencial: estado.credencial } : {}),
      });
    } catch (error) {
      this.logger.warn(
        `No salió la prueba del correo ${p.clave}: ${error instanceof Error ? error.message : 'error desconocido'}`,
      );
      throw conflicto('No se pudo enviar el correo de prueba. Inténtalo otra vez.');
    }
    const destino = enmascararCorreo(modo.activo ? (modo.correo ?? email) : email);
    await this.bd.conAlcance(alcance, async (tx) => {
      await this.auditar(tx, alcance, p, await idDePlantilla(tx, p), 'probar', ip, null, {
        destino,
      });
    });
    return { destino, mensaje: `Enviamos el correo de prueba a ${destino}.` };
  }

  /** PATCH /plantillas-correo/modo-pruebas (RN-NOT-10): solo NOVIT. */
  async cambiarModo(
    alcance: AlcanceSolicitud,
    dto: ActualizarModoPruebasDto,
    ip: string | null,
  ): Promise<ModoPruebasRespuesta> {
    exigirNovit(alcance);
    if (!dto.activo && !sePuedeApagar(this.config)) {
      throw conflicto(MENSAJES_PLANTILLA.dominioSinVerificar);
    }
    const modo = await this.bd.conAlcance(alcance, async (tx) => {
      // Bloquea la fila: la pantalla de integraciones escribe el mismo JSON.
      const [fila] = await tx.$queryRaw<{ id: string; config: unknown }[]>`
        SELECT id, config FROM integracion
        WHERE tipo = 'correo' AND aseguradora_id IS NULL FOR UPDATE`;
      if (fila === undefined) {
        throw conflicto('Falta la integración de correo: el modo de pruebas sigue encendido.');
      }
      const config = { ...(fila.config as Record<string, unknown> | null) };
      const antes = {
        modo_pruebas: config.modo_pruebas ?? null,
        correo_pruebas: config.correo_pruebas ?? null,
      };
      config.modo_pruebas = dto.activo;
      if (dto.correo !== undefined) {
        config.correo_pruebas = dto.correo === null ? null : dto.correo.trim().toLowerCase();
      }
      const nuevo = resolverModoPruebas(config, this.config);
      if (nuevo.activo && nuevo.correo === null) {
        throw invalido('correo', MENSAJES_PLANTILLA.correoPruebas, 'RN-NOT-10');
      }
      await tx.integracion.update({ where: { id: fila.id }, data: { config: config as never } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: null,
        accion: `${PREFIJO_ACCION}modo_pruebas`,
        entidad: 'integracion',
        entidad_id: fila.id,
        antes,
        despues: {
          modo_pruebas: config.modo_pruebas,
          correo_pruebas: config.correo_pruebas ?? null,
        },
        ip,
      });
      return nuevo;
    });
    return this.respuestaModo(alcance, modo);
  }

  /** GET /plantillas-correo/historial: solo NOVIT. */
  historial(alcance: AlcanceSolicitud): Promise<HistorialPlantillasRespuesta> {
    exigirNovit(alcance);
    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.registroAuditoria.findMany({
        where: { accion: { startsWith: PREFIJO_ACCION } },
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        take: MAXIMO_HISTORIAL,
      });
      const ids = (xs: (string | null)[]): string[] => [
        ...new Set(xs.filter((x): x is string => x !== null)),
      ];
      const usuarios = await tx.usuario.findMany({
        where: { id: { in: ids(filas.map((f) => f.usuario_id)) } },
        select: { id: true, nombres: true, apellido_paterno: true },
      });
      const empresas = await tx.empresa.findMany({
        where: { id: { in: ids(filas.map((f) => f.empresa_id)) } },
        select: { id: true, razon_social: true },
      });
      return {
        datos: filas.map((f) => {
          const antes = f.antes as Record<string, unknown> | null;
          const despues = f.despues as Record<string, unknown> | null;
          const clave = typeof despues?.clave === 'string' ? despues.clave : null;
          const u = usuarios.find((x) => x.id === f.usuario_id);
          return {
            id: f.id,
            creado_en: f.creado_en.toISOString(),
            accion: f.accion,
            usuario:
              u === undefined ? null : [u.nombres, u.apellido_paterno].filter(Boolean).join(' '),
            empresa: empresas.find((e) => e.id === f.empresa_id)?.razon_social ?? null,
            clave,
            nombre: clave === null ? null : (plantillaCorreo(clave)?.nombre ?? null),
            antes,
            despues,
          };
        }),
      };
    });
  }

  // ── Modo de pruebas ───────────────────────────────────────────────────────

  private async modoPruebas(): Promise<ModoPruebas> {
    const fila = await this.bd.conSistema((tx) =>
      tx.integracion.findFirst({
        where: { tipo: 'correo', aseguradora_id: null },
        select: { config: true },
      }),
    );
    return resolverModoPruebas(fila?.config ?? null, this.config);
  }

  private respuestaModo(alcance: AlcanceSolicitud, m: ModoPruebas): ModoPruebasRespuesta {
    const novit = alcance.alcance === 'todo';
    return {
      activo: m.activo,
      correo: m.correo === null || novit ? m.correo : enmascararCorreo(m.correo),
      se_puede_apagar: novit && sePuedeApagar(this.config),
    };
  }

  // ── Escritura ─────────────────────────────────────────────────────────────

  private async guardar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    p: PlantillaCorreo,
    textos: CambiosTexto,
    momento: CambiosMomento,
    ip: string | null,
  ): Promise<void> {
    const ambito = ambitoDe(alcance);
    if (ambito.dueno !== 'plataforma' && momento.activa === true) {
      const novit = (await ajustesDePlataforma(tx, [p.clave])).get(p.clave);
      if (novit?.activa === false) throw conflicto(MENSAJES_PLANTILLA.apagadaPorNovit);
    }
    const plantillaId = await idDePlantilla(tx, p);
    const evento = eventoDelCorreo(p);
    if (ambito.dueno === 'empresa' && evento !== null) {
      await this.guardarAutomatizacion(tx, alcance, p, plantillaId, evento, ambito.id, momento, ip);
      return;
    }
    // Dos ediciones a la vez no crean dos filas ni se pisan.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`plantilla_ajuste:${plantillaId}`}, 0))`;
    const fila = await filaDe(tx, plantillaId, ambito);
    // Un texto igual al original no se guarda: así sigue las mejoras del catálogo.
    const cambios = {
      ...(textos.asunto !== undefined
        ? { asunto: textos.asunto === p.asunto ? null : textos.asunto }
        : {}),
      ...(textos.mensaje !== undefined
        ? { mensaje: textos.mensaje === p.mensaje ? null : textos.mensaje }
        : {}),
      ...(textos.boton !== undefined
        ? { boton: textos.boton === p.boton ? null : textos.boton }
        : {}),
      ...(momento.activa !== undefined ? { activa: momento.activa } : {}),
      ...(momento.config !== undefined ? { config: configParaGuardar(momento.config) } : {}),
    };
    if (fila === null) {
      await tx.plantillaAjuste.create({
        data: {
          plantilla_id: plantillaId,
          ...whereDe(ambito),
          ...cambios,
          actualizado_por: alcance.usuario_id,
        },
      });
    } else {
      await tx.plantillaAjuste.update({
        where: { id: fila.id },
        data: { ...cambios, actualizado_por: alcance.usuario_id },
      });
    }
    // Un correo que el catálogo trae apagado y NOVIT enciende no avisa por lo ocurrido mientras tanto.
    if (evento !== null && !p.inicia && momento.activa === true && fila?.activa !== true) {
      await tx.automatizacion.updateMany({
        where: { evento, de_base: true },
        data: { vigente_desde: new Date() },
      });
    }
    const previo = fila === null ? null : auditable(fila);
    await this.auditar(
      tx,
      alcance,
      p,
      plantillaId,
      accionDe(momento, Object.keys(cambios).length),
      ip,
      previo === null
        ? null
        : Object.fromEntries(
            Object.keys(cambios).map((k) => [k, previo[k as keyof typeof previo]]),
          ),
      cambios,
    );
  }

  /** Correo de automatización de una empresa: su estado y sus días van en `automatizacion`. */
  private async guardarAutomatizacion(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    p: PlantillaCorreo,
    plantillaId: string,
    evento: EventoAutomatizacion,
    empresaId: string,
    momento: CambiosMomento,
    ip: string | null,
  ): Promise<void> {
    const ahora = new Date();
    await asegurarAutomatizacionesBase(tx, ahora, [empresaId]);
    const filas = await automatizacionesVigentes(
      tx,
      await tx.automatizacion.findMany({
        where: { empresa_id: empresaId, evento },
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
        select: { id: true, evento: true, de_base: true, activa: true, dias: true },
      }),
    );
    const principal = filas.find((f) => f.activa) ?? filas[0];
    if (principal === undefined) throw noEncontrado();
    const dias = momento.config?.tipo === 'dias' ? momento.config.valor : undefined;
    // La empresa pudo crear varias del mismo evento: apagado, no sale ninguna.
    const cambian = momento.activa === false ? filas : [principal];
    for (const f of cambian) {
      const suDias = f === principal && dias !== undefined ? dias : f.dias;
      // Pedir lo que ya rige no la hace suya: sigue lo que configure NOVIT (RN-NOT-09).
      if (f.de_base && momento.activa !== false && suDias === f.dias) {
        if (momento.activa === undefined || f.activa) continue;
      }
      await tx.automatizacion.update({
        where: { id: f.id },
        data: {
          de_base: false,
          activa: momento.activa ?? f.corre,
          dias: suDias,
          // Al encenderla no avisa por lo ocurrido antes.
          ...(momento.activa === true && !f.corre ? { vigente_desde: ahora } : {}),
        },
      });
    }
    await this.auditar(
      tx,
      alcance,
      p,
      plantillaId,
      accionDe(momento, (momento.activa !== undefined ? 1 : 0) + (dias !== undefined ? 1 : 0)),
      ip,
      {
        ...(momento.activa !== undefined ? { activa: principal.activa } : {}),
        ...(dias !== undefined ? { dias: principal.dias } : {}),
      },
      {
        ...(momento.activa !== undefined ? { activa: momento.activa } : {}),
        ...(dias !== undefined ? { dias } : {}),
        automatizacion_id: principal.id,
      },
    );
  }

  private async auditar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    p: PlantillaCorreo,
    plantillaId: string,
    accion: string,
    ip: string | null,
    antes: Record<string, unknown> | null,
    despues: Record<string, unknown>,
  ): Promise<void> {
    await registrarAuditoria(tx, {
      usuario_id: alcance.usuario_id,
      empresa_id: alcance.alcance === 'empresa' ? alcance.empresa_id : null,
      accion: `${PREFIJO_ACCION}${accion}`,
      entidad: 'plantilla_mensaje',
      entidad_id: plantillaId,
      ...(antes === null ? {} : { antes }),
      despues: { clave: p.clave, ...despues },
      ip,
    });
  }
}

// ── Alcance ─────────────────────────────────────────────────────────────────

function ambitoDe(alcance: AlcanceSolicitud): Ambito {
  if (alcance.alcance === 'todo') return { dueno: 'plataforma' };
  if (alcance.alcance === 'aseguradora' && alcance.aseguradora_id !== null) {
    return { dueno: 'aseguradora', id: alcance.aseguradora_id };
  }
  if (alcance.alcance === 'empresa' && alcance.empresa_id !== null) {
    return { dueno: 'empresa', id: alcance.empresa_id };
  }
  throw sinPermiso();
}

const whereDe = (a: Ambito): { empresa_id: string | null; aseguradora_id: string | null } => ({
  empresa_id: a.dueno === 'empresa' ? a.id : null,
  aseguradora_id: a.dueno === 'aseguradora' ? a.id : null,
});

function exigirNovit(alcance: AlcanceSolicitud): void {
  if (alcance.alcance !== 'todo') throw sinPermiso();
}

/** La plantilla si está en el alcance; si no, 404 como cualquier registro ajeno (RN-SEG-08). */
function visible(alcance: AlcanceSolicitud, clave: string, tipo: TipoAseguradora): PlantillaCorreo {
  const p = plantillasVisibles(alcance.alcance, tipo).find((x) => x.clave === clave);
  if (p === undefined) throw noEncontrado();
  return p;
}

const invalido = (campo: string, mensaje: string, codigo = 'RN-NOT-08') =>
  errorValidacion([{ campo, codigo, mensaje }]);

/** Una edición que solo cambia el estado se lee mejor como activar o desactivar. */
function accionDe(momento: CambiosMomento, cambios: number): string {
  if (momento.activa === undefined || cambios !== 1) return 'editar';
  return momento.activa ? 'activar' : 'desactivar';
}

/** T-172 (#625): marca de quien mira o prueba la plantilla; NOVIT, la predeterminada. */
async function marcaDelAlcance(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
): Promise<string | null> {
  if (alcance.marca !== undefined) return alcance.marca.clave;
  if (alcance.empresa_id !== null) return marcaDeEmpresa(tx, alcance.empresa_id);
  if (alcance.aseguradora_id === null) return null;
  const a = await tx.aseguradora.findUnique({
    where: { id: alcance.aseguradora_id },
    select: { clave: true },
  });
  return a?.clave ?? null;
}

// ── Lecturas ────────────────────────────────────────────────────────────────

async function idDePlantilla(tx: TransaccionPrisma, p: PlantillaCorreo): Promise<string> {
  const fila = await tx.plantillaMensaje.findUnique({
    where: { clave_canal: { clave: p.clave, canal: 'correo' } },
    select: { id: true },
  });
  if (fila === null) throw noEncontrado();
  return fila.id;
}

const SELECCION_FILA = {
  id: true,
  asunto: true,
  mensaje: true,
  boton: true,
  activa: true,
  config: true,
} as const;

const filaDe = (tx: TransaccionPrisma, plantillaId: string, ambito: Ambito) =>
  tx.plantillaAjuste.findFirst({
    where: { plantilla_id: plantillaId, ...whereDe(ambito) },
    select: SELECCION_FILA,
  });

const auditable = (f: AjustePlataforma) => ({
  asunto: f.asunto,
  mensaje: f.mensaje,
  boton: f.boton,
  activa: f.activa,
  config: f.config ?? null,
});

function unica(xs: PlantillaCorreoRespuesta[]): PlantillaCorreoRespuesta {
  const [x] = xs;
  if (x === undefined) throw noEncontrado();
  return x;
}

async function leer(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  plantillas: readonly PlantillaCorreo[],
): Promise<PlantillaCorreoRespuesta[]> {
  const ambito = ambitoDe(alcance);
  const plataforma = await ajustesDePlataforma(tx);
  const propios: ReadonlyMap<string, AjustePropio> =
    ambito.dueno === 'plataforma'
      ? new Map()
      : ((await ajustesPropios(tx, ambito.dueno, [ambito.id], plantillas)).get(ambito.id) ??
        new Map());
  // Quien no es de NOVIT solo lee los textos: los ve como le llegan a su gente.
  const marca = marcaPorClave(await marcaDelAlcance(tx, alcance));
  const enMarca = <T extends { asunto: string; mensaje: string; boton: string | null }>(
    t: T,
  ): T => ({
    ...t,
    asunto: textoDeMarca(t.asunto, marca),
    mensaje: textoDeMarca(t.mensaje, marca),
    boton: t.boton === null ? null : textoDeMarca(t.boton, marca),
  });
  return plantillas.map((p) => {
    const novit = plataforma.get(p.clave) ?? null;
    const propio = duenoDelAjuste(p) === ambito.dueno ? (propios.get(p.clave) ?? null) : null;
    return {
      clave: p.clave,
      rol: p.rol,
      nombre: p.nombre,
      cuando: textoDeMarca(p.cuando, marca),
      diseno: p.diseno,
      saludo: p.saludo,
      fija: p.fija,
      nueva: p.nueva,
      nota: p.nota === null ? null : textoDeMarca(p.nota, marca),
      ...enMarca(textoDelCorreo(p, novit)),
      original: enMarca({
        asunto: p.asunto,
        mensaje: p.mensaje,
        boton: p.boton,
        config: p.config,
      }),
      activa: correoActivo(p, novit, propio),
      config: configDelCorreo(p, novit, propio),
      variables: variablesDePlantilla(p),
      ejemplo: ejemploCorreo(p, marca),
      puede: puedeConPlantilla(p, alcance.alcance),
    };
  });
}
