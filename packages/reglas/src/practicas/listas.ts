/**
 * Listas de pasos de la práctica en el puesto (T-170 #621, RN-PRA-03), por código de curso del catálogo
 * general. Para que otro curso tenga práctica basta con agregar aquí su lista: la configuración, las
 * pantallas y el reporte la toman solos.
 *
 * El `id` de un paso no cambia ni se reutiliza: con él se cuenta el paso que más se refuerza. Los textos
 * sí se pueden corregir, porque cada registro guarda su copia.
 */
export interface PasoPractica {
  id: string;
  titulo: string;
  detalle: string;
  critico: boolean;
}

export interface ListaPractica {
  /** Título de la lección para repasar, sin «Ejercicio:» ni «[MUESTRA]». Si no está, se abre el curso. */
  leccion: string;
  pasos: readonly PasoPractica[];
}

export const LISTAS_PRACTICA: Readonly<Record<string, ListaPractica>> = {
  // Bloqueo y etiquetado: los pasos de su ejercicio «Ordena los pasos» (T-152 #587).
  LOTO: {
    leccion: 'Ordena los pasos',
    pasos: [
      {
        id: 'prepara',
        titulo: 'Se prepara',
        detalle: 'Identifica todas las energías y avisa al equipo',
        critico: false,
      },
      {
        id: 'apaga',
        titulo: 'Apaga',
        detalle: 'Detiene el equipo con su parada normal',
        critico: false,
      },
      {
        id: 'aisla',
        titulo: 'Aísla',
        detalle: 'Corta cada fuente de energía',
        critico: true,
      },
      {
        id: 'bloquea',
        titulo: 'Bloquea y etiqueta',
        detalle: 'Pone su candado y su tarjeta',
        critico: true,
      },
      {
        id: 'libera',
        titulo: 'Libera',
        detalle: 'Descarga la energía acumulada',
        critico: true,
      },
      {
        id: 'verifica',
        titulo: 'Verifica',
        detalle: 'Mide e intenta arrancar, con todos lejos',
        critico: true,
      },
    ],
  },
};

/** Códigos de los cursos que tienen lista de pasos. */
export const CURSOS_CON_LISTA: readonly string[] = Object.keys(LISTAS_PRACTICA);

export const listaPractica = (codigo: string): ListaPractica | undefined =>
  Object.hasOwn(LISTAS_PRACTICA, codigo) ? LISTAS_PRACTICA[codigo] : undefined;
