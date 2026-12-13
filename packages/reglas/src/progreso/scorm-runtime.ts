import type { VersionScorm } from '../cursos-gestion/scorm.js';

/**
 * Entorno de ejecución SCORM del reproductor (HU-T05 #65, RN-CUR-10, decisión #19): el objeto
 * `API` (SCORM 1.2) y `API_1484_11` (SCORM 2004) que busca el paquete en la ventana que lo abre.
 * Implementa el modelo de datos que se guarda en `scorm_ejecucion` para retomar el paquete donde
 * quedó; el puntaje interno se guarda solo como dato (no cuenta para la nota).
 *
 * Es código puro (sin DOM): el reproductor lo instala en `window` y guarda con `alGuardar`.
 */

/** Datos de `scorm_ejecucion` (03 §4.4). */
export interface EstadoScorm {
  lesson_location: string | null;
  suspend_data: string | null;
  completion_status: string | null;
  success_status: string | null;
  score_raw: number | null;
  total_time: string | null;
}

export const ESTADO_SCORM_VACIO: EstadoScorm = {
  lesson_location: null,
  suspend_data: null,
  completion_status: null,
  success_status: null,
  score_raw: null,
  total_time: null,
};

export interface Alumno {
  id: string;
  nombre: string;
}

// ── Tiempos ──────────────────────────────────────────────────────────────────

/** Segundos de un CMITimespan 1.2 («HHHH:MM:SS.SS») o de una duración ISO 8601 de 2004 («PT1H2M3.5S»). */
export function segundosDeTiempo(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null;
  const t = texto.trim();
  const v12 = /^(\d{2,4}):(\d{2}):(\d{2})(\.\d{1,2})?$/.exec(t);
  if (v12) {
    const [, h = '0', m = '0', s = '0', d = ''] = v12;
    if (Number(m) > 59 || Number(s) > 59) return null;
    return Number(h) * 3600 + Number(m) * 60 + Number(s) + (d === '' ? 0 : Number(d));
  }
  const iso =
    /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d{1,2})?)S)?)?$/.exec(
      t,
    );
  if (iso && t !== 'P' && !t.endsWith('T')) {
    const [an, me, di, h, m, s] = iso.slice(1).map((x) => (x ? Number(x) : 0));
    return (
      (an ?? 0) * 31_536_000 +
      (me ?? 0) * 2_592_000 +
      (di ?? 0) * 86_400 +
      (h ?? 0) * 3600 +
      (m ?? 0) * 60 +
      (s ?? 0)
    );
  }
  return null;
}

/** Duración ISO 8601 («PT1H2M3.5S»), el formato que se guarda en `scorm_ejecucion.total_time`. */
export function tiempoIso(segundos: number): string {
  const total = Math.max(0, Math.round(segundos * 100) / 100);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.round((total % 60) * 100) / 100;
  return `PT${h > 0 ? `${h}H` : ''}${m > 0 ? `${m}M` : ''}${s > 0 || (h === 0 && m === 0) ? `${s}S` : ''}`;
}

/** CMITimespan de SCORM 1.2 («0001:02:03.50»). */
export function tiempo12(segundos: number): string {
  const total = Math.max(0, segundos);
  const h = Math.min(9999, Math.floor(total / 3600));
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s.toFixed(2).padStart(5, '0');
  return `${String(h).padStart(4, '0')}:${String(m).padStart(2, '0')}:${ss}`;
}

// ── Valores admitidos ────────────────────────────────────────────────────────

const ESTADOS_12 = ['passed', 'completed', 'failed', 'incomplete', 'browsed', 'not attempted'];
const COMPLETION_2004 = ['completed', 'incomplete', 'not attempted', 'unknown'];
const SUCCESS_2004 = ['passed', 'failed', 'unknown'];
const EXIT_12 = ['time-out', 'suspend', 'logout', ''];
const EXIT_2004 = ['time-out', 'suspend', 'logout', 'normal', ''];

const esDecimal = (v: string) => /^-?\d{1,5}(\.\d{1,2})?$/.test(v.trim());

/** Errores de SCORM 1.2 (RTE 3.3) y 2004 (RTE 3.1.7) que usa el entorno. */
const ERRORES: Readonly<Record<string, string>> = {
  '0': 'No error',
  '101': 'General exception',
  '103': 'Already initialized',
  '104': 'Content instance terminated',
  '112': 'Termination before initialization',
  '113': 'Termination after termination',
  '122': 'Retrieve data before initialization',
  '123': 'Retrieve data after termination',
  '132': 'Store data before initialization',
  '133': 'Store data after termination',
  '142': 'Commit before initialization',
  '143': 'Commit after termination',
  '201': 'Invalid argument error',
  '301': 'Not initialized',
  '401': 'Not implemented error',
  '403': 'Element is read only',
  '404': 'Element is write only',
  '405': 'Incorrect data type',
  '406': 'Data model element type mismatch',
};

type Fase = 'sin_iniciar' | 'iniciado' | 'terminado';

/**
 * Una sesión del paquete: se abre con Initialize / LMSInitialize y se cierra con Terminate /
 * LMSFinish. Cada Commit, LMSCommit o cierre llama a `alGuardar` con el estado acumulado.
 */
export class SesionScorm {
  private fase: Fase = 'sin_iniciar';
  private error = '0';
  private estado: EstadoScorm;
  private sesionSeg = 0;
  private salida = '';
  private scoreMin = '';
  private scoreMax = '';
  private scoreScaled = '';
  private progreso = '';
  private comentarios = '';
  private readonly totalInicial: number;
  private readonly entrada: string;

  constructor(
    readonly version: VersionScorm,
    inicial: EstadoScorm | null,
    private readonly alumno: Alumno,
    private readonly alGuardar: (estado: EstadoScorm) => void,
  ) {
    this.estado = { ...ESTADO_SCORM_VACIO, ...(inicial ?? {}) };
    this.totalInicial = segundosDeTiempo(this.estado.total_time) ?? 0;
    const retoma = this.estado.suspend_data !== null || this.estado.lesson_location !== null;
    this.entrada = retoma ? 'resume' : 'ab-initio';
    if (this.estado.completion_status === null) {
      this.estado.completion_status = 'not attempted';
    }
  }

  /** Estado que se guardará (con el tiempo total acumulado). */
  get datos(): EstadoScorm {
    return { ...this.estado, total_time: tiempoIso(this.totalInicial + this.sesionSeg) };
  }

  // ── API de SCORM 1.2 ──
  api12(): Record<string, (...args: string[]) => string> {
    return {
      LMSInitialize: (a = '') => this.iniciar(a),
      LMSFinish: (a = '') => this.terminar(a),
      LMSGetValue: (e = '') => this.leer(e),
      LMSSetValue: (e = '', v = '') => this.escribir(e, v),
      LMSCommit: (a = '') => this.confirmar(a),
      LMSGetLastError: () => this.error,
      LMSGetErrorString: (c = '') => ERRORES[c] ?? '',
      LMSGetDiagnostic: (c = '') => ERRORES[c === '' ? this.error : c] ?? '',
    };
  }

  // ── API de SCORM 2004 ──
  api2004(): Record<string, (...args: string[]) => string> {
    return {
      Initialize: (a = '') => this.iniciar(a),
      Terminate: (a = '') => this.terminar(a),
      GetValue: (e = '') => this.leer(e),
      SetValue: (e = '', v = '') => this.escribir(e, v),
      Commit: (a = '') => this.confirmar(a),
      GetLastError: () => this.error,
      GetErrorString: (c = '') => ERRORES[c] ?? '',
      GetDiagnostic: (c = '') => ERRORES[c === '' ? this.error : c] ?? '',
    };
  }

  private get es12(): boolean {
    return this.version === '1.2';
  }

  private ok(valor = 'true'): string {
    this.error = '0';
    return valor;
  }

  private falla(codigo: string, valor = 'false'): string {
    this.error = codigo;
    return valor;
  }

  private iniciar(argumento: string): string {
    if (argumento !== '') return this.falla('201');
    if (this.fase === 'iniciado') return this.falla(this.es12 ? '101' : '103');
    if (this.fase === 'terminado') return this.falla(this.es12 ? '101' : '104');
    this.fase = 'iniciado';
    return this.ok();
  }

  private terminar(argumento: string): string {
    if (argumento !== '') return this.falla('201');
    if (this.fase === 'sin_iniciar') return this.falla(this.es12 ? '301' : '112');
    if (this.fase === 'terminado') return this.falla(this.es12 ? '101' : '113');
    this.fase = 'terminado';
    this.alGuardar(this.datos);
    return this.ok();
  }

  private confirmar(argumento: string): string {
    if (argumento !== '') return this.falla('201');
    if (this.fase === 'sin_iniciar') return this.falla(this.es12 ? '301' : '142');
    if (this.fase === 'terminado') return this.falla(this.es12 ? '101' : '143');
    this.alGuardar(this.datos);
    return this.ok();
  }

  private leer(elemento: string): string {
    if (this.fase === 'sin_iniciar') return this.falla(this.es12 ? '301' : '122', '');
    if (this.fase === 'terminado' && !this.es12) return this.falla('123', '');
    const r = this.es12 ? this.leer12(elemento) : this.leer2004(elemento);
    if (r === undefined) return this.falla(this.es12 ? '401' : '401', '');
    if (r === SOLO_ESCRITURA) return this.falla(this.es12 ? '404' : '405', '');
    return this.ok(r);
  }

  private escribir(elemento: string, valor: string): string {
    if (this.fase === 'sin_iniciar') return this.falla(this.es12 ? '301' : '132');
    if (this.fase === 'terminado') return this.falla(this.es12 ? '101' : '133');
    const codigo = this.es12
      ? this.escribir12(elemento, valor)
      : this.escribir2004(elemento, valor);
    return codigo === '0' ? this.ok() : this.falla(codigo);
  }

  // ── Modelo de datos 1.2 ──
  private leer12(e: string): string | undefined | typeof SOLO_ESCRITURA {
    const s = this.estado;
    switch (e) {
      case 'cmi.core._children':
        return 'student_id,student_name,lesson_location,credit,lesson_status,entry,score,total_time,lesson_mode,exit,session_time';
      case 'cmi.core.student_id':
        return this.alumno.id;
      case 'cmi.core.student_name':
        return this.alumno.nombre;
      case 'cmi.core.lesson_location':
        return s.lesson_location ?? '';
      case 'cmi.core.credit':
        return 'credit';
      case 'cmi.core.lesson_status':
        return s.completion_status ?? 'not attempted';
      case 'cmi.core.entry':
        return this.entrada;
      case 'cmi.core.score._children':
        return 'raw,min,max';
      case 'cmi.core.score.raw':
        return s.score_raw === null ? '' : String(s.score_raw);
      case 'cmi.core.score.min':
        return this.scoreMin;
      case 'cmi.core.score.max':
        return this.scoreMax;
      case 'cmi.core.total_time':
        return tiempo12(this.totalInicial);
      case 'cmi.core.lesson_mode':
        return 'normal';
      case 'cmi.core.exit':
      case 'cmi.core.session_time':
        return SOLO_ESCRITURA;
      case 'cmi.suspend_data':
        return s.suspend_data ?? '';
      case 'cmi.launch_data':
        return '';
      case 'cmi.comments':
        return this.comentarios;
      case 'cmi.comments_from_lms':
        return '';
      default:
        return undefined;
    }
  }

  private escribir12(e: string, v: string): string {
    switch (e) {
      case 'cmi.core.lesson_location':
        if (v.length > 255) return '405';
        this.estado.lesson_location = v;
        return '0';
      case 'cmi.core.lesson_status':
        if (!ESTADOS_12.includes(v) || v === 'not attempted') return '405';
        this.estado.completion_status = v;
        if (v === 'passed' || v === 'failed') this.estado.success_status = v;
        return '0';
      case 'cmi.core.score.raw':
        return this.puntaje(v, (n) => (this.estado.score_raw = n), '405');
      case 'cmi.core.score.min':
        if (v !== '' && !esDecimal(v)) return '405';
        this.scoreMin = v;
        return '0';
      case 'cmi.core.score.max':
        if (v !== '' && !esDecimal(v)) return '405';
        this.scoreMax = v;
        return '0';
      case 'cmi.core.exit':
        if (!EXIT_12.includes(v)) return '405';
        this.salida = v;
        return '0';
      case 'cmi.core.session_time': {
        const seg = segundosDeTiempo(v);
        if (seg === null || !/^\d{2,4}:/.test(v)) return '405';
        this.sesionSeg = seg;
        return '0';
      }
      case 'cmi.suspend_data':
        if (v.length > 4096) return '405';
        this.estado.suspend_data = v;
        return '0';
      case 'cmi.comments':
        if (v.length > 4096) return '405';
        this.comentarios = v;
        return '0';
      default:
        return this.leer12(e) === undefined ? '401' : '403';
    }
  }

  // ── Modelo de datos 2004 ──
  private leer2004(e: string): string | undefined | typeof SOLO_ESCRITURA {
    const s = this.estado;
    switch (e) {
      case 'cmi._version':
        return '1.0';
      case 'cmi.learner_id':
        return this.alumno.id;
      case 'cmi.learner_name':
        return this.alumno.nombre;
      case 'cmi.location':
        return s.lesson_location ?? '';
      case 'cmi.credit':
        return 'credit';
      case 'cmi.mode':
        return 'normal';
      case 'cmi.entry':
        return this.entrada;
      case 'cmi.completion_status':
        return s.completion_status ?? 'unknown';
      case 'cmi.success_status':
        return s.success_status ?? 'unknown';
      case 'cmi.score._children':
        return 'scaled,raw,min,max';
      case 'cmi.score.raw':
        return s.score_raw === null ? '' : String(s.score_raw);
      case 'cmi.score.min':
        return this.scoreMin;
      case 'cmi.score.max':
        return this.scoreMax;
      case 'cmi.score.scaled':
        return this.scoreScaled;
      case 'cmi.progress_measure':
        return this.progreso;
      case 'cmi.completion_threshold':
      case 'cmi.scaled_passing_score':
      case 'cmi.launch_data':
        return '';
      case 'cmi.total_time':
        return tiempoIso(this.totalInicial);
      case 'cmi.suspend_data':
        return s.suspend_data ?? '';
      case 'cmi.exit':
      case 'cmi.session_time':
        return SOLO_ESCRITURA;
      default:
        return undefined;
    }
  }

  private escribir2004(e: string, v: string): string {
    switch (e) {
      case 'cmi.location':
        if (v.length > 1000) return '406';
        this.estado.lesson_location = v;
        return '0';
      case 'cmi.completion_status':
        if (!COMPLETION_2004.includes(v)) return '406';
        this.estado.completion_status = v;
        return '0';
      case 'cmi.success_status':
        if (!SUCCESS_2004.includes(v)) return '406';
        this.estado.success_status = v;
        return '0';
      case 'cmi.score.raw':
        return this.puntaje(v, (n) => (this.estado.score_raw = n), '406');
      case 'cmi.score.min':
        if (!esDecimal(v)) return '406';
        this.scoreMin = v;
        return '0';
      case 'cmi.score.max':
        if (!esDecimal(v)) return '406';
        this.scoreMax = v;
        return '0';
      case 'cmi.score.scaled': {
        const n = Number(v);
        if (v.trim() === '' || !Number.isFinite(n) || n < -1 || n > 1) return '406';
        this.scoreScaled = v;
        return '0';
      }
      case 'cmi.progress_measure': {
        const n = Number(v);
        if (v.trim() === '' || !Number.isFinite(n) || n < 0 || n > 1) return '406';
        this.progreso = v;
        return '0';
      }
      case 'cmi.exit':
        if (!EXIT_2004.includes(v)) return '406';
        this.salida = v;
        return '0';
      case 'cmi.session_time': {
        const seg = segundosDeTiempo(v);
        if (seg === null || !v.startsWith('P')) return '406';
        this.sesionSeg = seg;
        return '0';
      }
      case 'cmi.suspend_data':
        if (v.length > 64_000) return '406';
        this.estado.suspend_data = v;
        return '0';
      default:
        return this.leer2004(e) === undefined ? '401' : '404';
    }
  }

  private puntaje(v: string, guardar: (n: number) => void, tipo: string): string {
    if (!esDecimal(v)) return tipo;
    guardar(Number(v));
    return '0';
  }

  /** ¿El paquete llamó a Initialize / LMSInitialize? */
  get iniciada(): boolean {
    return this.fase !== 'sin_iniciar';
  }

  /** `cmi.exit` / `cmi.core.exit` que dejó el paquete (informativo). */
  get exit(): string {
    return this.salida;
  }
}

const SOLO_ESCRITURA = Symbol('solo-escritura');

/**
 * Código JavaScript de `SesionScorm` y de todo lo que usa, para el entorno que se inyecta en el
 * contenido aislado (T-19 #184): el paquete corre en un origen opaco y no ve la ventana del
 * reproductor, así que su `API` / `API_1484_11` vive dentro del propio contenido. Se arma con el
 * código de este módulo (no se duplica) y `puente-scorm.test.ts` comprueba que se comporta igual.
 * Define `SesionScorm` en el ámbito donde se evalúe.
 */
export function fuenteSesionScorm(): string {
  const constantes = {
    ESTADO_SCORM_VACIO,
    ESTADOS_12,
    COMPLETION_2004,
    SUCCESS_2004,
    EXIT_12,
    EXIT_2004,
    ERRORES,
  };
  return [
    ...Object.entries(constantes).map(([n, v]) => `const ${n} = ${JSON.stringify(v)};`),
    `const SOLO_ESCRITURA = Symbol('solo-escritura');`,
    `const esDecimal = ${esDecimal.toString()};`,
    segundosDeTiempo.toString(),
    tiempoIso.toString(),
    tiempo12.toString(),
    `const SesionScorm = ${SesionScorm.toString()};`,
  ].join('\n');
}
