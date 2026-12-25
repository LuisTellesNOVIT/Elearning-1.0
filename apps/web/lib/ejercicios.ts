/** Datos de los ejercicios interactivos de un curso (T-155 #592): `public/ejercicios/<código>/`. */
export interface Punto {
  nombre: string;
  /** Centro y tamaño, en % de la escena. */
  caja: [number, number, number, number];
  peligro: boolean;
  /** Qué pasa ahí. */
  titulo: string;
  /** Por qué importa y qué se hace. */
  texto: string;
}

export interface Opcion {
  texto: string;
  correcta: boolean;
  /** La consecuencia que se ve en el dibujo. */
  titulo: string;
  porque: string;
  imagen: string;
}

export interface EjerciciosCurso {
  codigo: string;
  peligros: {
    titulo: string;
    intro: string;
    /** Orienta sin decir la respuesta. */
    pista: string;
    imagen: string;
    alt: string;
    puntos: Punto[];
  };
  pasos: {
    /** Parte del curso donde va; si falta, la 2. */
    parte?: 1 | 2;
    titulo: string;
    intro: string;
    cierre: string;
    /** En el orden correcto. `porque`: lo que se le dice si toca otro cuando toca este. */
    pasos: { titulo: string; texto: string; porque: string }[];
  };
  decidir: {
    decisiones: { pregunta: string; imagen: string; alt: string; opciones: Opcion[] }[];
  };
}

/** Null si el curso no tiene ejercicios o no se pudieron cargar: la lección se ve escrita. */
export async function cargarEjercicios(codigo: string): Promise<EjerciciosCurso | null> {
  if (!/^[A-Z0-9-]+$/.test(codigo)) return null;
  try {
    const r = await fetch(`/ejercicios/${codigo}/ejercicio.json`);
    return r.ok ? ((await r.json()) as EjerciciosCurso) : null;
  } catch {
    return null;
  }
}

/** Orden en que se muestran los pasos: fijo, y nunca con el primero arriba. */
export function mezclar(n: number): number[] {
  const orden = Array.from({ length: n }, (_, i) => i);
  const pares = orden.filter((i) => i % 2 === 1);
  const impares = orden.filter((i) => i % 2 === 0);
  return [...pares.reverse(), ...impares];
}
