/** Cliente de «Repasos» (T-160 #601; RN-RPS-01, RN-RPS-02 y RN-RPS-07): /repasos de 07-api-rest.md. */
import { enviarJson, pedir } from '../usuarios/api';

export type AlcanceRepaso = 'todos' | 'alto_riesgo' | 'elegidos';

export interface ValoresRepaso {
  activo: boolean;
  dias: number[];
  preguntas: number;
  alcance: AlcanceRepaso;
  curso_ids: string[];
  plazo_dias: number;
  avisar_correo: boolean;
}

export interface ConfiguracionRepaso extends ValoresRepaso {
  /** De quién es la configuración vigente. */
  origen: 'empresa' | 'aseguradora' | 'inicial';
  /** Se edita la general y no la de una empresa. */
  general: boolean;
  actualizado_en: string | null;
  empresas_con_propia: number;
  cursos: { id: string; titulo: string; alto_riesgo: boolean }[];
}

export interface Cifras {
  enviados: number;
  respondidos: number;
  pendientes: number;
  no_respondidos: number;
  aciertos_pct: number | null;
}

export interface ResultadosRepaso {
  periodo_dias: number;
  resumen: Cifras;
  cursos: (Cifras & { curso: { id: string; titulo: string } })[];
  mas_falladas: {
    pregunta_id: string;
    curso: string;
    enunciado: string;
    explicacion: string | null;
    respuestas: number;
    fallas: number;
  }[];
}

const CONFIGURACION = '/repasos/configuracion';

export const leerConfiguracion = () => pedir<ConfiguracionRepaso>(CONFIGURACION);

export const guardarConfiguracion = (v: ValoresRepaso) =>
  pedir<ConfiguracionRepaso>(CONFIGURACION, enviarJson('PUT', v));

export const usarGeneral = () => pedir<ConfiguracionRepaso>(CONFIGURACION, { method: 'DELETE' });

export const leerResultados = () => pedir<ResultadosRepaso>('/repasos/resultados');
