/**
 * Cliente de GET · PUT /cursos/{id}/evaluacion (HU-A05, #69; 07 §8). Usa el mismo `pedir` que la
 * administración de usuarios: `/v1` en el mismo dominio con el token del inicio de sesión (#59).
 */
import { ErrorApi, pedir } from '../../../usuarios/api';

export { ErrorApi, pedir };

export interface Evaluacion {
  curso: {
    id: string;
    titulo: string;
    codigo: string;
    estado: 'borrador' | 'publicado' | 'archivado';
    empresa_id: string | null;
  };
  banco: { id: string; nombre: string; preguntas: number } | null;
  configurada: boolean;
  cantidad_sorteo: number | null;
  cantidad_sugerida: number;
  nota_minima: number;
  intentos_max: number;
  espera_horas: number;
  tiempo_limite_min: number | null;
  mostrar_respuestas: boolean;
  nota_minima_de: 'empresa' | 'evaluacion';
  aviso: { suficiente: boolean; mensaje: string } | null;
}

export interface CuerpoEvaluacion {
  banco_id: string;
  cantidad_sorteo: number | null;
  nota_minima: number | null;
  intentos_max: number;
  espera_horas: number;
  tiempo_limite_min: number | null;
  mostrar_respuestas: boolean;
}
