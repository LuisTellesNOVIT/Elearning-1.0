/**
 * Guías de las charlas de 5 minutos del «Modo charla» (T-147 #580, RN-ACT-12): una por curso. Son
 * un apoyo opcional para quien dicta; no cambian la API, el curso base ni el registro.
 */
export interface GuiaCharla {
  /** Código del curso, p. ej. «LOTO». */
  codigo: string;
  /** Llena «Tema» (200 caracteres como máximo). */
  titulo: string;
  /** La idea central, en una frase. */
  idea: string;
  /** Qué llevar o mostrar. */
  mostrar: readonly string[];
  /** Cinco pasos. */
  guion: readonly { minuto: string; titulo: string; decir: readonly string[] }[];
  preguntas: readonly { pregunta: string; respuesta: string }[];
  /** Cuándo se detiene el trabajo; se lee después de «Detén el trabajo si…». */
  parar: string;
  /** Lo que el grupo acuerda. */
  compromiso: string;
}

/** Los textos requieren el visto bueno de un especialista en SST (#386). */
export const GUIAS_CHARLA: readonly GuiaCharla[] = [
  {
    codigo: 'LOTO',
    titulo: 'Riesgo eléctrico y bloqueo LOTO',
    idea: 'Un equipo apagado no es un equipo seguro: solo se interviene cuando está bloqueado, etiquetado y sin energía comprobada.',
    mostrar: [
      'Un candado personal con su llave',
      'Una tarjeta de «No operar» llena con nombre y fecha',
      'El tablero o el equipo que se intervendrá hoy, sin abrirlo',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Abre con una pregunta',
        decir: [
          '¿Quién ha visto que alguien encienda un equipo mientras otro lo repara?',
          'Hoy vemos cómo evitarlo con un candado y una tarjeta.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Explica el peligro',
        decir: [
          'La energía no es solo eléctrica: también hay presión, resortes, calor y cargas elevadas.',
          'Aunque el equipo esté apagado, puede quedar energía acumulada.',
        ],
      },
      {
        minuto: '2:00 – 3:30',
        titulo: 'Muestra los pasos',
        decir: [
          'Avisa, apaga y separa el equipo de todas sus fuentes de energía.',
          'Pon tu candado y tu tarjeta, y libera la energía acumulada.',
          'Comprueba que no arranca y que no hay energía antes de tocarlo.',
        ],
      },
      {
        minuto: '3:30 – 4:30',
        titulo: 'Haz las preguntas',
        decir: ['Deja que responda el grupo y completa lo que falte.'],
      },
      {
        minuto: '4:30 – 5:00',
        titulo: 'Cierra con el compromiso',
        decir: ['Lee el compromiso en voz alta y pide que el grupo lo confirme.'],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Quién puede retirar tu candado?',
        respuesta: 'Solo tú. Cada persona pone y retira su propio candado.',
      },
      {
        pregunta: '¿Basta con apagar el equipo en su botón?',
        respuesta: 'No. Hay que separarlo de la energía, bloquearlo y comprobar que no arranca.',
      },
    ],
    parar:
      'falta un candado, no conoces todas las fuentes de energía o no puedes comprobar que el equipo quedó sin energía.',
    compromiso: 'Nadie interviene un equipo sin su propio candado, su tarjeta y la comprobación.',
  },
];

/** La charla no guarda la guía: se reconoce porque el tema es igual al título. */
export const guiaPorTema = (tema: string): GuiaCharla | null =>
  GUIAS_CHARLA.find((g) => g.titulo === tema.trim()) ?? null;
