import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { CONTEXTO_SISTEMA, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  cifrasPractica,
  concordar,
  cumplimiento,
  enlaceDelCorreo,
  fechaCorta,
  fechaDeLima,
  rutaDelCorreo,
  nivelPrivacidad,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { esViolacionUnica } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { configuracionesDePractica } from '../../practicas/configuracion-practica.service.js';
import { cargarSituaciones, type PersonaPractica } from '../../practicas/situaciones.js';
import {
  cursoReservado,
  cursosSensibles,
  type PoliticaPrivacidad,
  restringir,
  SIN_RESTRICCION,
} from '../../privacidad/privacidad.js';
import { ServicioAlertas } from '../../observabilidad/alertas.service.js';
import type { DatosCumplimiento, ParConEmpresa } from '../../reportes/pares-cumplimiento.js';
import { idDeClave, Notificaciones } from '../notificaciones.service.js';
import { esHorarioNocturno, rellenar } from '../reglas-envio.js';
import {
  DIA_MS,
  diasDelResumen,
  type Frecuencia,
  inicioDelDia,
  mesDelResumen,
  periodoDelTurno,
  REVISION_DIARIA,
  REVISION_LUNES,
  sumarDias,
  type Turno,
  turnoPendiente,
} from './calendario.js';
import {
  certificadosPorVencer,
  cifrasTrabajadores,
  conMiles,
  cruzaUmbral,
  cursosAprobados,
  hayAtrasosNuevos,
  polizaPorVencer,
} from './cifras.js';
import {
  type CambioIntegracion,
  cambiosDeIntegraciones,
  registrarCambio,
} from './integraciones-caidas.js';
import {
  type AmbitoAvisos,
  AVISOS_ASEGURADORA,
  AVISOS_EMPRESA,
  AVISOS_PLATAFORMA,
  AVISOS_SIN_CIFRAS,
  type ClaveAviso,
  contarEnviados,
  contarFallidos,
  type Contexto,
  type Destinatario,
  type EmpresaAviso,
  leerCertificadosVencidos,
  leerContexto,
  leerCumplimiento,
  leerDestinatarios,
  leerPolizas,
  leerSuperadmins,
} from './lecturas.js';

export const ACCION_CORRIDA = 'aviso.corrida';
/** Corridas seguidas (una cada 15 minutos) que se reintenta un turno con fallos: dos horas. */
export const REINTENTOS_MAXIMOS = 8;
/** Certificados vencidos hace más de estos días ya no se avisan, aunque la tarea no haya corrido. */
const DIAS_CERTIFICADO_VENCIDO = 7;
const TIEMPO_LECTURA_MS = 60_000;

export interface ResumenAvisos {
  /** Turnos atendidos (un aviso de una empresa, una aseguradora o la plataforma). */
  turnos: number;
  /** Avisos nuevos pedidos al servicio de notificaciones. */
  pedidos: number;
  fallidos: number;
}

/** Última corrida, en registro_auditoria (accion ACCION_CORRIDA). */
interface Corrida {
  /** Primera corrida: nada de lo ocurrido antes de ese día se avisa. */
  inicio: Date;
  /** Hasta cuándo se atendieron los turnos. */
  hasta: Date;
  /** Corridas seguidas con fallos. */
  reintentos: number;
  /** % de cada empresa en la última revisión de empresa_bajo_cumplimiento. */
  cumplimiento: Record<string, number>;
}

interface Pedido {
  clave: ClaveAviso;
  destinatario: Pick<Destinatario, 'id' | 'nombres' | 'empresa_id'>;
  /** Parte propia de la clave de idempotencia: el dueño, el hecho y su periodo. */
  referencia: string;
  variables: Record<string, string>;
  /** Parámetros del enlace del botón (DESTINOS_CORREO). */
  enlace?: Record<string, string>;
  /** Por defecto, solo correo: son avisos de administración. */
  canales?: readonly ('correo' | 'whatsapp')[];
  audiencia?: 'trabajador' | 'administracion';
}

/** Lo que se acumula en una corrida. */
class Avance {
  turnos = 0;
  pedidos = 0;
  fallos = 0;
}

/** Las que revisan las prácticas en el puesto (T-170 #621). */
const AVISOS_PRACTICA = ['supervisor_practicas', 'empresa_practicas'] as const;
const esDePractica = (c: ClaveAviso): boolean => (AVISOS_PRACTICA as readonly string[]).includes(c);

const tieneRol = (d: Destinatario, clave: string): boolean =>
  d.roles.some((r) => r.rol.clave === clave);

const claveDe = (p: Pick<Pedido, 'clave' | 'referencia' | 'destinatario'>): string =>
  `aviso:${p.clave}:${p.referencia}:${p.destinatario.id}`;

/**
 * Avisos programados de las plantillas de correo (RN-NOT-12, T-135 #562): resúmenes, atrasos,
 * certificados, pólizas, bajo cumplimiento, integraciones y correos fallidos.
 *
 * - La frecuencia, el día, la hora, los días y el umbral salen de la configuración vigente (RN-NOT-09).
 * - `correr` atiende los turnos que pasaron desde la corrida anterior, así que puede correr tarde. Una
 *   corrida repetida no envía dos veces: cada aviso lleva una clave de idempotencia por destinatario y periodo.
 * - La primera corrida solo deja la marca: nada anterior al despliegue se avisa.
 * - Las cifras son las del Tablero: mismos pares y funciones de RN-REP-04.
 * - De 21:00 a 07:00 no corre (RN-NOT-02): se atiende a las 07:00 con las cifras de ese momento.
 * - Si no hay nada que decir, no se pide nada.
 */
@Injectable()
export class AvisosProgramadosService {
  private readonly logger = new Logger('AvisosProgramados');

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Optional() private readonly alertas?: ServicioAlertas,
  ) {}

  async correr(ahora: Date = new Date(), ambito?: AmbitoAvisos): Promise<ResumenAvisos> {
    const avance = new Avance();
    const resumen = (): ResumenAvisos => ({
      turnos: avance.turnos,
      pedidos: avance.pedidos,
      fallidos: avance.fallos,
    });
    if (esHorarioNocturno(ahora)) return resumen();

    const anterior = await this.ultimaCorrida(ambito);
    if (anterior === null) {
      // Lo que ya estaba caído solo se registra. Si no se pudo, sin marca: la siguiente vuelve a ser la primera.
      if (await this.integraciones(ahora, ambito, avance, true)) {
        await this.guardar(ambito, {
          inicio: ahora,
          hasta: ahora,
          reintentos: 0,
          cumplimiento: {},
        });
      }
      return resumen();
    }
    await this.integraciones(ahora, ambito, avance, false);
    // Un aviso de integración que falla se reintenta solo: su episodio no queda registrado.
    const fallosIntegracion = avance.fallos;

    const contexto = await this.leer((tx) => leerContexto(tx, ambito));
    const turnos = turnosPendientes(contexto, anterior.hasta, ahora);
    if (turnos.length === 0) return resumen();
    avance.turnos = turnos.length;

    const corrida = new CorridaAvisos(this, contexto, turnos, anterior, ahora, ambito, avance);
    const cumplimientos = await corrida.atender();

    const fallos = avance.fallos - fallosIntegracion;
    const reintentar = fallos > 0 && anterior.reintentos < REINTENTOS_MAXIMOS;
    if (fallos > 0 && !reintentar) {
      await this.alertas?.avisar({
        tipo: 'programacion_fallida',
        clave: 'programacion_fallida:avisos-programados',
        titulo: 'Hay avisos programados que no se pudieron enviar',
        detalle: { Fallos: fallos, 'Qué pasa ahora': 'Se atienden en su siguiente turno.' },
      });
    }
    await this.guardar(ambito, {
      inicio: anterior.inicio,
      // Con fallos, la corrida siguiente atiende los mismos turnos: lo ya pedido no se repite.
      hasta: reintentar ? anterior.hasta : ahora,
      reintentos: reintentar ? anterior.reintentos + 1 : 0,
      cumplimiento: { ...anterior.cumplimiento, ...cumplimientos },
    });
    return resumen();
  }

  /** Lectura con el contexto del sistema y el tiempo de los reportes. */
  leer<T>(trabajo: (tx: TransaccionPrisma) => Promise<T>): Promise<T> {
    return this.bd.conContexto(CONTEXTO_SISTEMA, trabajo, { timeout: TIEMPO_LECTURA_MS });
  }

  /** Corre un trabajo; si falla, lo registra y el turno se vuelve a atender en la corrida siguiente. */
  async intentar(que: string, avance: Avance, trabajo: () => Promise<void>): Promise<boolean> {
    try {
      await trabajo();
      return true;
    } catch (error) {
      this.logger.error(`No se pudo atender ${que}.`, error);
      avance.fallos += 1;
      return false;
    }
  }

  /** Pide un aviso una sola vez. Devuelve false si falló. */
  async pedir(p: Pedido, contexto: Pick<Contexto, 'asunto'>, avance: Avance): Promise<boolean> {
    return this.intentar(`el aviso ${p.clave}`, avance, async () => {
      const variables = {
        nombre: p.destinatario.nombres,
        ...p.variables,
        enlace: enlaceDelCorreo(p.clave, this.config.WEB_ORIGEN, p.enlace),
      };
      try {
        const r = await this.notificaciones.enviar({
          plantilla: p.clave,
          usuario_id: p.destinatario.id,
          empresa_id: p.destinatario.empresa_id,
          variables,
          origen: 'aviso',
          audiencia: p.audiencia ?? 'administracion',
          canales: p.canales ?? ['correo'],
          clave_idempotencia: claveDe(p),
          campana: {
            tipo: 'aviso',
            titulo: recortar(
              rellenar(concordar(contexto.asunto(p.clave), variables), variables),
              120,
            ),
            enlace: rutaDelCorreo(p.clave, p.enlace),
          },
        });
        if (r.existente !== true) avance.pedidos += 1;
      } catch (error) {
        // Dos corridas a la vez: la otra ya lo pidió.
        if (!esViolacionUnica(error)) throw error;
      }
    });
  }

  /** De estos pedidos, los que aún no se hicieron (ni envío ni campana). */
  async sinPedir(pedidos: readonly Pedido[]): Promise<Pedido[]> {
    if (pedidos.length === 0) return [];
    const envios = new Map(pedidos.map((p) => [idDeClave(claveDe(p)), p]));
    const campanas = new Map(pedidos.map((p) => [idDeClave(claveDe(p), 'notificacion'), p]));
    return this.leer(async (tx) => {
      const filas = await tx.envioMensaje.findMany({
        where: { id: { in: [...envios.keys()] } },
        select: { id: true, estado: true, intentos: true },
      });
      const avisadas = await tx.notificacion.findMany({
        where: { id: { in: [...campanas.keys()] } },
        select: { id: true },
      });
      const hechos = new Set([
        ...filas.map((f) => envios.get(f.id)),
        ...avisadas.map((f) => campanas.get(f.id)),
      ]);
      // Uno en cola sin tomarse se pide otra vez: el servicio de notificaciones lo vuelve a encolar.
      for (const f of filas) {
        if (f.estado === 'en_cola' && f.intentos === 0) hechos.delete(envios.get(f.id));
      }
      return pedidos.filter((p) => !hechos.has(p));
    });
  }

  /** integracion_caida: un aviso por caída a cada superadmin; si cae el correo, solo en la campana. */
  private async integraciones(
    ahora: Date,
    ambito: AmbitoAvisos | undefined,
    avance: Avance,
    primera: boolean,
  ): Promise<boolean> {
    return this.intentar('la revisión de integraciones', avance, async () => {
      const cambios = await this.leer((tx) => cambiosDeIntegraciones(tx, ahora, ambito));
      if (primera) {
        for (const c of cambios) await this.leer((tx) => registrarCambio(tx, c));
        return;
      }
      if (cambios.length === 0) return;
      const { contexto, superadmins } = await this.leer(async (tx) => ({
        contexto: await leerContexto(tx, { aseguradoras: [], superadmins: [], serie: '' }),
        superadmins: await leerSuperadmins(tx, ambito),
      }));
      for (const c of cambios) {
        if (c.caida && !(await this.avisarCaida(c, superadmins, contexto, avance))) continue;
        await this.leer((tx) => registrarCambio(tx, c));
      }
    });
  }

  private async avisarCaida(
    c: CambioIntegracion,
    superadmins: readonly Destinatario[],
    contexto: Contexto,
    avance: Avance,
  ): Promise<boolean> {
    let ok = true;
    for (const destinatario of superadmins) {
      const hecho = await this.pedir(
        {
          clave: 'integracion_caida',
          destinatario,
          referencia: `${c.id}:${c.episodio}`,
          variables: { integracion: c.nombre, fecha: fechaCorta(c.fecha), motivo: c.motivo },
          enlace: { integracion_id: c.id },
          canales: c.tipo === 'correo' ? [] : ['correo'],
        },
        contexto,
        avance,
      );
      ok &&= hecho;
    }
    return ok;
  }

  // ── Marca de la última corrida ─────────────────────────────────────────────

  private async ultimaCorrida(ambito: AmbitoAvisos | undefined): Promise<Corrida | null> {
    const fila = await this.leer((tx) =>
      tx.registroAuditoria.findFirst({
        where: {
          accion: ACCION_CORRIDA,
          despues: { path: ['serie'], equals: ambito?.serie ?? 'tarea' },
        },
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        select: { despues: true },
      }),
    );
    if (fila === null) return null;
    const d = fila.despues as unknown as {
      inicio: string;
      hasta: string;
      reintentos: number;
      cumplimiento: Record<string, number>;
    };
    return { ...d, inicio: new Date(d.inicio), hasta: new Date(d.hasta) };
  }

  private async guardar(ambito: AmbitoAvisos | undefined, c: Corrida): Promise<void> {
    await this.leer((tx) =>
      registrarAuditoria(tx, {
        accion: ACCION_CORRIDA,
        entidad: 'aviso_programado',
        despues: { serie: ambito?.serie ?? 'tarea', ...c },
      }),
    );
  }
}

interface TurnoDe extends Turno {
  clave: ClaveAviso;
  /** Empresa o aseguradora; null en los de la plataforma y en certificado_vencido. */
  dueno: string | null;
}

/** Turnos que pasaron desde la corrida anterior, de cada aviso y su dueño. */
function turnosPendientes(c: Contexto, marca: Date, ahora: Date): TurnoDe[] {
  const turnos: TurnoDe[] = [];
  const sumar = (clave: ClaveAviso, dueno: string | null) => {
    const config = c.config(clave, dueno);
    const porDefecto = esDePractica(clave) ? REVISION_LUNES : REVISION_DIARIA;
    const f: Frecuencia = config?.tipo === 'frecuencia' ? config : porDefecto;
    const t = turnoPendiente(f, marca, ahora);
    if (t !== null) turnos.push({ ...t, clave, dueno });
  };
  // RN-ORG-03: una empresa suspendida no recibe avisos.
  const activas = c.empresas.filter((e) => e.estado === 'activa');
  for (const e of activas) for (const clave of AVISOS_EMPRESA) sumar(clave, e.id);
  for (const a of new Set(c.empresas.map((e) => e.aseguradora_id))) {
    for (const clave of AVISOS_ASEGURADORA) sumar(clave, a);
  }
  sumar('certificado_vencido', null);
  for (const clave of AVISOS_PLATAFORMA) sumar(clave, null);
  return turnos;
}

/** Una corrida con turnos: lee cada aseguradora una sola vez y pide sus avisos. */
class CorridaAvisos {
  private readonly hoy: Date;
  private readonly activas: EmpresaAviso[];
  private readonly porDueno = new Map<string, TurnoDe>();
  private readonly cumplimientos: Record<string, number> = {};
  /** Cursos sensibles (RN-SEG-15); se leen con cada aseguradora. */
  private sensibles: ReadonlySet<string> = new Set();

  constructor(
    private readonly servicio: AvisosProgramadosService,
    private readonly contexto: Contexto,
    turnos: readonly TurnoDe[],
    private readonly anterior: Corrida,
    private readonly ahora: Date,
    private readonly ambito: AmbitoAvisos | undefined,
    private readonly avance: Avance,
  ) {
    this.hoy = fechaDeLima(ahora);
    this.activas = contexto.empresas.filter((e) => e.estado === 'activa');
    for (const t of turnos) this.porDueno.set(`${t.clave}|${t.dueno ?? ''}`, t);
  }

  private turno(clave: ClaveAviso, dueno: string | null): TurnoDe | undefined {
    return this.porDueno.get(`${clave}|${dueno ?? ''}`);
  }

  /** Atiende todo y devuelve el % de cada empresa revisada por empresa_bajo_cumplimiento. */
  async atender(): Promise<Record<string, number>> {
    if (this.turno('certificado_vencido', null) !== undefined) {
      await this.servicio.intentar('certificado_vencido', this.avance, () =>
        this.certificadosVencidos(),
      );
    }
    const semana = this.turno('plataforma_resumen', null);
    const totales = { activos: 0, aprobados: 0 };
    let completos = true;
    for (const aseguradora of new Set(this.contexto.empresas.map((e) => e.aseguradora_id))) {
      if (semana === undefined && !this.tieneTurnos(aseguradora)) continue;
      const leida = await this.servicio.intentar(`la aseguradora ${aseguradora}`, this.avance, () =>
        this.aseguradora(aseguradora, semana, totales),
      );
      completos &&= leida;
    }
    const fallidos = this.turno('correos_fallidos', null);
    if (fallidos !== undefined || semana !== undefined) {
      const superadmins = await this.servicio.leer((tx) => leerSuperadmins(tx, this.ambito));
      if (fallidos !== undefined) {
        await this.servicio.intentar('correos_fallidos', this.avance, () =>
          this.correosFallidos(fallidos, superadmins),
        );
      }
      // Con una aseguradora sin leer, las cifras no serían las del Tablero: se espera al reintento.
      if (semana !== undefined && completos) {
        await this.servicio.intentar('plataforma_resumen', this.avance, () =>
          this.plataforma(semana, superadmins, totales),
        );
      }
    }
    return this.cumplimientos;
  }

  private tieneTurnos(aseguradora: string): boolean {
    const duenos = new Set([
      aseguradora,
      ...this.activas.filter((e) => e.aseguradora_id === aseguradora).map((e) => e.id),
    ]);
    return [...this.porDueno.values()].some((t) => t.dueno !== null && duenos.has(t.dueno));
  }

  private pedir(p: Pedido): Promise<boolean> {
    return this.servicio.pedir(p, this.contexto, this.avance);
  }

  private async aseguradora(
    id: string,
    semana: TurnoDe | undefined,
    totales: { activos: number; aprobados: number },
  ): Promise<void> {
    const todas = this.contexto.empresas.filter((e) => e.aseguradora_id === id);
    const activas = todas.filter((e) => e.estado === 'activa');
    const cartera = this.turno('cartera_resumen', id);
    const bajo = this.turno('empresa_bajo_cumplimiento', id);
    const conCifras = activas.filter((e) =>
      AVISOS_EMPRESA.some((c) => !AVISOS_SIN_CIFRAS.has(c) && this.turno(c, e.id) !== undefined),
    );
    // El consolidado del Tablero cuenta también las suspendidas.
    const paraLeer = [cartera, bajo, semana].some((t) => t !== undefined) ? todas : conCifras;
    const conPracticas = activas.filter((e) =>
      AVISOS_PRACTICA.some((c) => this.turno(c, e.id) !== undefined),
    );
    const { personas, datos, polizas, practicas, configs, sensibles } = await this.servicio.leer(
      async (tx) => ({
        sensibles: await cursosSensibles(tx),
        personas: await leerDestinatarios(tx, {
          empresas: activas.map((e) => e.id),
          aseguradoras: [id],
        }),
        datos: await leerCumplimiento(
          tx,
          paraLeer.map((e) => e.id),
        ),
        polizas: await leerPolizas(
          tx,
          activas.map((e) => e.id),
        ),
        ...(await this.leerPracticas(
          tx,
          conPracticas.map((e) => e.id),
        )),
      }),
    );
    this.sensibles = sensibles;
    const pares = new Map<string, ParConEmpresa[]>();
    for (const p of datos.pares) {
      const lista = pares.get(p.empresa_id);
      if (lista === undefined) pares.set(p.empresa_id, [p]);
      else lista.push(p);
    }

    for (const e of activas) {
      const suyos = pares.get(e.id) ?? [];
      const gente = personas.filter((d) => d.empresa_id === e.id);
      await this.empresa(e, suyos, datos, gente);
      if (this.turno('poliza_por_vencer', e.id) !== undefined) {
        await this.polizaDeEmpresa(e, polizas.get(e.id) ?? [], gente);
      }
      const politica = this.politica(e);
      const porRegistrar = practicas.filter(
        (p) => p.empresa_id === e.id && !cursoReservado(politica, p.curso.id),
      );
      if (porRegistrar.length > 0) {
        await this.practicas(e, porRegistrar, gente, configs.get(e.id)?.avisar_correo ?? true);
      }
    }

    const admins = personas.filter((d) => d.empresa_id === null && d.aseguradora_id === id);
    if (cartera !== undefined) await this.cartera(id, cartera, activas, datos, pares, admins);
    if (bajo !== undefined) await this.bajoCumplimiento(id, bajo, activas, pares, admins);
    const vencen = this.turno('polizas_por_vencer', id);
    if (vencen !== undefined) await this.polizasDeAseguradora(id, vencen, polizas, admins);
    if (semana !== undefined) {
      totales.activos += cifrasTrabajadores(datos.pares, this.hoy).total;
      totales.aprobados += cursosAprobados(datos.pares, datos.aprobaciones, diasDelResumen(semana));
    }
  }

  /** Avisos del supervisor (los trabajadores de sus sedes, RN-SEG-08) y del admin de empresa. */
  private async empresa(
    e: EmpresaAviso,
    pares: readonly ParConEmpresa[],
    todos: DatosCumplimiento,
    gente: readonly Destinatario[],
  ): Promise<void> {
    // RN-SEG-15: ninguna cifra del aviso cuenta un curso que esa persona no ve.
    const visibles = (suyos: readonly ParConEmpresa[]): DatosCumplimiento =>
      restringir({ ...todos, pares: [...suyos] }, this.politica(e));
    for (const d of gente) {
      if (tieneRol(d, 'supervisor')) {
        const sedes = new Set(
          d.roles.filter((r) => r.rol.clave === 'supervisor').map((r) => r.sede_id),
        );
        const datos = visibles(pares.filter((p) => p.sede_id !== null && sedes.has(p.sede_id)));
        const equipo = datos.pares;
        await this.resumen('supervisor_resumen', e, equipo, datos, d);
        await this.atrasados('supervisor_atrasados', e, equipo, d);
        await this.certificadosDelEquipo(e, equipo, d);
      }
      if (tieneRol(d, 'admin_empresa')) {
        const datos = visibles(pares);
        await this.resumen('empresa_resumen', e, datos.pares, datos, d);
        await this.atrasados('obligatorios_vencidos', e, datos.pares, d);
      }
    }
  }

  private politica(e: EmpresaAviso): PoliticaPrivacidad {
    const nivel = nivelPrivacidad({
      alcance: 'empresa',
      tipo_aseguradora: e.aseguradora.tipo,
      tipo_empresa: e.tipo,
    });
    return nivel === 'detalle' ? SIN_RESTRICCION : { nivel, sensibles: this.sensibles };
  }

  private async leerPracticas(tx: TransaccionPrisma, empresas: readonly string[]) {
    const configs = await configuracionesDePractica(tx, empresas);
    const todas = await cargarSituaciones(tx, configs, { ahora: this.ahora });
    return { configs, practicas: todas.filter((p) => p.situacion.estado !== 'demostrada') };
  }

  /**
   * RN-PRA-09: al supervisor, las de sus sedes; al admin de empresa, las de los supervisores y las de
   * las sedes sin un supervisor activo. Nadie recibe la propia. Sin correo configurado, solo la campana.
   */
  private async practicas(
    e: EmpresaAviso,
    porRegistrar: readonly PersonaPractica[],
    gente: readonly Destinatario[],
    conCorreo: boolean,
  ): Promise<void> {
    const sedesDe = (d: Destinatario) =>
      d.roles.flatMap((r) => (r.rol.clave === 'supervisor' ? (r.sede_id ?? []) : []));
    const cubiertas = new Set(gente.flatMap(sedesDe));
    const delSupervisor = (p: PersonaPractica) =>
      !p.usuario.supervisor && p.usuario.sede_id !== null && cubiertas.has(p.usuario.sede_id);
    for (const d of gente) {
      const sedes = new Set(sedesDe(d));
      const ajenas = porRegistrar.filter((p) => p.usuario.id !== d.id);
      await this.avisoDePracticas(
        'supervisor_practicas',
        e,
        ajenas.filter((p) => delSupervisor(p) && sedes.has(p.usuario.sede_id ?? '')),
        d,
        conCorreo,
      );
      if (tieneRol(d, 'admin_empresa')) {
        const suyas = ajenas.filter((p) => !delSupervisor(p));
        await this.avisoDePracticas('empresa_practicas', e, suyas, d, conCorreo);
      }
    }
  }

  private async avisoDePracticas(
    clave: (typeof AVISOS_PRACTICA)[number],
    e: EmpresaAviso,
    lista: readonly PersonaPractica[],
    destinatario: Destinatario,
    conCorreo: boolean,
  ): Promise<void> {
    const t = this.turno(clave, e.id);
    if (t === undefined || lista.length === 0) return;
    const c = cifrasPractica(lista.map((p) => p.situacion));
    await this.pedir({
      clave,
      destinatario,
      referencia: `${e.id}:${periodoDelTurno(t)}`,
      variables: {
        empresa: e.razon_social,
        cantidad: String(c.total),
        pendientes: String(c.pendientes),
        reforzar: String(c.por_reforzar),
        fuera: String(c.fuera_de_plazo),
      },
      canales: conCorreo ? ['correo'] : [],
    });
  }

  private async resumen(
    clave: 'supervisor_resumen' | 'empresa_resumen',
    e: EmpresaAviso,
    pares: readonly ParConEmpresa[],
    datos: DatosCumplimiento,
    destinatario: Destinatario,
  ): Promise<void> {
    const t = this.turno(clave, e.id);
    if (t === undefined) return;
    const c = cifrasTrabajadores(pares, this.hoy);
    if (c.total === 0) return;
    // El del supervisor dice «% al día» (trabajadores); el de la empresa, el cumplimiento.
    const porcentaje =
      clave === 'supervisor_resumen'
        ? Math.round((c.al_dia / c.total) * 100)
        : (cumplimiento(pares).porcentaje ?? 0);
    await this.pedir({
      clave,
      destinatario,
      referencia: `${e.id}:${periodoDelTurno(t)}`,
      variables: {
        empresa: e.razon_social,
        porcentaje: String(porcentaje),
        al_dia: String(c.al_dia),
        total: String(c.total),
        atrasados: String(c.atrasados),
        aprobados: String(cursosAprobados(pares, datos.aprobaciones, diasDelResumen(t))),
      },
    });
  }

  private async atrasados(
    clave: 'supervisor_atrasados' | 'obligatorios_vencidos',
    e: EmpresaAviso,
    pares: readonly ParConEmpresa[],
    destinatario: Destinatario,
  ): Promise<void> {
    const t = this.turno(clave, e.id);
    if (t === undefined || !hayAtrasosNuevos(pares, fechaDeLima(t.desde), this.hoy)) return;
    await this.pedir({
      clave,
      destinatario,
      referencia: `${e.id}:${periodoDelTurno(t)}`,
      variables: {
        empresa: e.razon_social,
        atrasados: String(cifrasTrabajadores(pares, this.hoy).atrasados),
      },
    });
  }

  private async certificadosDelEquipo(
    e: EmpresaAviso,
    equipo: readonly ParConEmpresa[],
    destinatario: Destinatario,
  ): Promise<void> {
    const t = this.turno('supervisor_certificados', e.id);
    if (t === undefined) return;
    // Un certificado pasa a «Por vencer», con su recertificación, según los días de la empresa
    // (RN-CER-04): antes de eso el correo no puede decir que ya la tiene asignada.
    const dias = Math.min(this.dias('supervisor_certificados', e.id), e.alerta_vencimiento_dias);
    const c = certificadosPorVencer(equipo, dias, this.hoy, t.desde, this.ahora);
    if (!c.nuevos) return;
    await this.pedir({
      clave: 'supervisor_certificados',
      destinatario,
      referencia: `${e.id}:${periodoDelTurno(t)}`,
      variables: { cantidad: String(c.cantidad), dias: String(dias) },
    });
  }

  private dias(clave: ClaveAviso, dueno: string): number {
    const c = this.contexto.config(clave, dueno);
    return c?.tipo === 'dias' ? c.valor : 30;
  }

  private umbral(aseguradora: string): number {
    const c = this.contexto.config('empresa_bajo_cumplimiento', aseguradora);
    return c?.tipo === 'umbral' ? c.valor : 60;
  }

  /** Una vez por póliza y admin. No avisa las que ya estaban en el plazo antes de la primera corrida. */
  private async polizaDeEmpresa(
    e: EmpresaAviso,
    polizas: Parameters<typeof polizaPorVencer>[0],
    gente: readonly Destinatario[],
  ): Promise<void> {
    const p = polizaPorVencer(polizas, this.dias('poliza_por_vencer', e.id), this.hoy);
    if (p === null || p.entro < inicioDelDia(fechaDeLima(this.anterior.inicio))) return;
    const pedidos = gente
      .filter((d) => tieneRol(d, 'admin_empresa'))
      .map((destinatario): Pedido => ({
        clave: 'poliza_por_vencer',
        destinatario,
        referencia: `${p.id}:${p.vigencia_hasta.toISOString().slice(0, 10)}`,
        variables: {
          empresa: e.razon_social,
          poliza: p.numero,
          vence_en: fechaCorta(p.vigencia_hasta),
        },
      }));
    for (const pedido of await this.servicio.sinPedir(pedidos)) await this.pedir(pedido);
  }

  private async polizasDeAseguradora(
    id: string,
    t: TurnoDe,
    polizas: ReadonlyMap<string, Parameters<typeof polizaPorVencer>[0]>,
    admins: readonly Destinatario[],
  ): Promise<void> {
    const dias = this.dias('polizas_por_vencer', id);
    const vencen = [...polizas.values()].flatMap((lista) => {
      const p = polizaPorVencer(lista, dias, this.hoy);
      return p === null ? [] : [p];
    });
    if (!vencen.some((p) => p.entro > t.desde && p.entro <= this.ahora)) return;
    for (const destinatario of admins) {
      await this.pedir({
        clave: 'polizas_por_vencer',
        destinatario,
        referencia: `${id}:${periodoDelTurno(t)}`,
        variables: { cantidad: String(vencen.length), dias: String(dias) },
      });
    }
  }

  private async cartera(
    id: string,
    t: TurnoDe,
    activas: readonly EmpresaAviso[],
    datos: DatosCumplimiento,
    pares: ReadonlyMap<string, ParConEmpresa[]>,
    admins: readonly Destinatario[],
  ): Promise<void> {
    const { porcentaje } = cumplimiento(datos.pares);
    if (activas.length === 0 || porcentaje === null) return;
    const umbral = this.umbral(id);
    const seguimiento = activas.filter((e) => {
      const p = cumplimiento(pares.get(e.id) ?? []).porcentaje;
      return p !== null && p <= umbral;
    }).length;
    for (const destinatario of admins) {
      await this.pedir({
        clave: 'cartera_resumen',
        destinatario,
        referencia: `${id}:${periodoDelTurno(t)}`,
        variables: {
          periodo: mesDelResumen(t),
          porcentaje: String(porcentaje),
          total: String(activas.length),
          atrasados: String(seguimiento),
        },
      });
    }
  }

  /** Un aviso cuando la empresa pasa de estar por encima del umbral a estar en él o por debajo. */
  private async bajoCumplimiento(
    id: string,
    t: TurnoDe,
    activas: readonly EmpresaAviso[],
    pares: ReadonlyMap<string, ParConEmpresa[]>,
    admins: readonly Destinatario[],
  ): Promise<void> {
    const umbral = this.umbral(id);
    for (const e of activas) {
      const { porcentaje } = cumplimiento(pares.get(e.id) ?? []);
      if (porcentaje === null) continue;
      let ok = true;
      if (cruzaUmbral(this.anterior.cumplimiento[e.id], porcentaje, umbral)) {
        for (const destinatario of admins) {
          const hecho = await this.pedir({
            clave: 'empresa_bajo_cumplimiento',
            destinatario,
            referencia: `${e.id}:${periodoDelTurno(t)}`,
            variables: { empresa: e.razon_social, porcentaje: String(porcentaje) },
            enlace: { empresa_id: e.id },
          });
          ok &&= hecho;
        }
      }
      // Si un aviso falló, queda el % anterior para que el reintento vuelva a ver el cruce.
      if (ok) this.cumplimientos[e.id] = porcentaje;
    }
  }

  /** Al trabajador, uno por certificado, el día que pasa a «Vencido» (RN-CER-04). */
  private async certificadosVencidos(): Promise<void> {
    const inicio = fechaDeLima(this.anterior.inicio);
    const minimo = sumarDias(this.hoy, -DIAS_CERTIFICADO_VENCIDO);
    const vencidos = await this.servicio.leer((tx) =>
      leerCertificadosVencidos(tx, {
        empresas: this.activas.map((e) => e.id),
        desde: inicio > minimo ? inicio : minimo,
        hasta: new Date(this.hoy.getTime() - DIA_MS),
      }),
    );
    const pedidos = vencidos.map((c): Pedido => ({
      clave: 'certificado_vencido',
      destinatario: {
        id: c.usuario_id,
        nombres: c.usuario.nombres,
        empresa_id: c.empresa_id,
      },
      referencia: c.id,
      variables: { curso: c.curso.titulo, vence_en: fechaCorta(c.vence_en) },
      enlace: { curso_id: c.curso_id },
      canales: ['correo', 'whatsapp'],
      audiencia: 'trabajador',
    }));
    for (const p of await this.servicio.sinPedir(pedidos)) await this.pedir(p);
  }

  private async correosFallidos(t: TurnoDe, superadmins: readonly Destinatario[]): Promise<void> {
    const { cantidad, integracion } = await this.servicio.leer(async (tx) => ({
      cantidad: await contarFallidos(tx, {
        desde: inicioDelDia(fechaDeLima(t.desde)),
        antesDe: inicioDelDia(fechaDeLima(t.momento)),
      }),
      integracion: await tx.integracion.findFirst({
        where: { tipo: 'correo', aseguradora_id: null },
        select: { id: true },
      }),
    }));
    if (cantidad === 0) return;
    for (const destinatario of superadmins) {
      await this.pedir({
        clave: 'correos_fallidos',
        destinatario,
        referencia: periodoDelTurno(t),
        variables: { cantidad: conMiles(cantidad) },
        enlace: { integracion_id: integracion?.id ?? 'correo' },
      });
    }
  }

  private async plataforma(
    t: TurnoDe,
    superadmins: readonly Destinatario[],
    totales: { activos: number; aprobados: number },
  ): Promise<void> {
    if (this.activas.length === 0 || totales.activos === 0) return;
    const dias = diasDelResumen(t);
    const enviados = await this.servicio.leer((tx) =>
      contarEnviados(tx, {
        desde: inicioDelDia(dias.desde),
        antesDe: inicioDelDia(sumarDias(dias.hasta, 1)),
      }),
    );
    for (const destinatario of superadmins) {
      await this.pedir({
        clave: 'plataforma_resumen',
        destinatario,
        referencia: periodoDelTurno(t),
        variables: {
          total: conMiles(this.activas.length),
          activos: conMiles(totales.activos),
          aprobados: conMiles(totales.aprobados),
          cantidad: conMiles(enviados),
        },
      });
    }
  }
}

function recortar(texto: string, largo: number): string {
  const linea = texto.replace(/\s*\n\s*/g, ' ');
  return linea.length <= largo ? linea : `${linea.slice(0, largo - 1).trimEnd()}…`;
}
