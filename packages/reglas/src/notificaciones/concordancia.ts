import { type MarcaPortal, textoDeMarca } from '../marcas/registro.js';

/**
 * Concordancia de los correos con las cantidades 0 y 1 (T-144 #576): «Tienes 1 curso esperándote», no
 * «1 cursos». Trabaja sobre el texto de la plantilla, antes de poner los datos: nunca cambia lo que
 * escribió una persona. Una frase que NOVIT reescribió en la pantalla y ya no coincide queda como está.
 */
interface Frase {
  /** Variable que decide. */
  variable: string;
  /** Texto de la plantilla, tal cual. */
  de: string;
  uno?: string;
  cero?: string;
}

const FRASES: readonly Frase[] = [
  // repaso_disponible
  {
    variable: 'dias',
    de: 'Ya pasaron {{dias}} días desde que aprobaste',
    uno: 'Ya pasó {{dias}} día desde que aprobaste',
  },
  {
    variable: 'cantidad',
    de: 'con {{cantidad}} preguntas cortas',
    uno: 'con {{cantidad}} pregunta corta',
  },
  // bienvenida
  {
    variable: 'cantidad',
    de: 'Tienes {{cantidad}} cursos esperándote. Cada uno toma unos 18 minutos y puedes hacerlo desde tu celular.',
    uno: 'Tienes {{cantidad}} curso esperándote. Toma unos 18 minutos y puedes hacerlo desde tu celular.',
    cero: 'Todavía no tienes cursos asignados. Cuando tu empresa te asigne uno, lo verás en Mis cursos.',
  },
  // ruta_asignada y ruta_completada
  {
    variable: 'cantidad',
    de: 'con {{cantidad}} cursos en orden',
    uno: 'con {{cantidad}} curso',
  },
  {
    variable: 'cantidad',
    de: 'Empieza por {{curso}}. Al aprobarlo se abre el siguiente.',
    uno: 'Empieza por {{curso}}.',
  },
  {
    variable: 'cantidad',
    de: 'Aprobaste los {{cantidad}} cursos de la ruta',
    uno: 'Aprobaste el curso de la ruta',
  },
  // Resúmenes de supervisor y empresa
  {
    variable: 'al_dia',
    de: '{{al_dia}} de {{total}} trabajadores de tu equipo están al día',
    uno: '{{al_dia}} de {{total}} trabajadores de tu equipo está al día',
  },
  {
    variable: 'al_dia',
    de: '{{al_dia}} de {{total}} trabajadores están al día',
    uno: '{{al_dia}} de {{total}} trabajadores está al día',
  },
  {
    variable: 'total',
    de: '{{total}} trabajadores de tu equipo están',
    uno: '{{total}} trabajador de tu equipo está',
  },
  {
    variable: 'total',
    de: '{{total}} trabajadores están',
    uno: '{{total}} trabajador está',
  },
  {
    variable: 'total',
    de: '{{total}} trabajadores de la planilla ya activaron su cuenta o fueron',
    uno: '{{total}} trabajador de la planilla ya activó su cuenta o fue',
  },
  { variable: 'total', de: '{{total}} trabajadores', uno: '{{total}} trabajador' },
  {
    variable: 'aprobados',
    de: 'Esta semana se aprobaron {{aprobados}} cursos',
    uno: 'Esta semana se aprobó {{aprobados}} curso',
    cero: 'Esta semana no se aprobaron cursos',
  },
  {
    variable: 'aprobados',
    de: 'Se aprobaron {{aprobados}} cursos',
    uno: 'Se aprobó {{aprobados}} curso',
    cero: 'No se aprobaron cursos',
  },
  {
    variable: 'atrasados',
    de: 'hay {{atrasados}} trabajadores atrasados',
    uno: 'hay {{atrasados}} trabajador atrasado',
    cero: 'no hay trabajadores atrasados',
  },
  // supervisor_atrasados y obligatorios_vencidos
  {
    variable: 'atrasados',
    de: '{{atrasados}} trabajadores de tu equipo están atrasados',
    uno: '{{atrasados}} trabajador de tu equipo está atrasado',
  },
  {
    variable: 'atrasados',
    de: '{{atrasados}} trabajadores de tu equipo no terminaron sus cursos',
    uno: '{{atrasados}} trabajador de tu equipo no terminó sus cursos',
  },
  {
    variable: 'atrasados',
    de: 'Conversa con ellos y ayúdalos a ponerse al día.',
    uno: 'Conversa con esa persona y ayúdale a ponerse al día.',
  },
  {
    variable: 'atrasados',
    de: '{{atrasados}} trabajadores con cursos',
    uno: '{{atrasados}} trabajador con cursos',
  },
  {
    variable: 'atrasados',
    de: '{{atrasados}} trabajadores de {{empresa}} no terminaron',
    uno: '{{atrasados}} trabajador de {{empresa}} no terminó',
  },
  {
    variable: 'atrasados',
    de: 'Puedes enviarles un recordatorio',
    uno: 'Puedes enviarle un recordatorio',
  },
  // Certificados por vencer
  {
    variable: 'cantidad',
    de: '{{cantidad}} certificados de tu equipo vencen',
    uno: '{{cantidad}} certificado de tu equipo vence',
  },
  {
    variable: 'cantidad',
    de: 'Cada trabajador ya tiene asignada',
    uno: 'El trabajador ya tiene asignada',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} certificados que vencen',
    uno: '{{cantidad}} certificado que vence',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} certificados por vencer',
    uno: '{{cantidad}} certificado por vencer',
  },
  {
    variable: 'cantidad',
    de: 'A cada trabajador se le asignó',
    uno: 'Al trabajador se le asignó',
  },
  // importacion_lista
  {
    variable: 'correctos',
    de: '{{correctos}} trabajadores cargados',
    uno: '{{correctos}} trabajador cargado',
    cero: 'ningún trabajador cargado',
  },
  {
    variable: 'errores',
    de: 'Cargamos {{correctos}} trabajadores y {{errores}} filas tienen errores.\n\nDescarga el Excel con los errores, corrígelo y vuelve a subirlo.',
    uno: 'Cargamos {{correctos}} trabajadores y {{errores}} fila tiene errores.\n\nDescarga el Excel con el error, corrígelo y vuelve a subirlo.',
    cero: 'Cargamos {{correctos}} trabajadores y ninguna fila tiene errores.',
  },
  {
    variable: 'correctos',
    de: 'Cargamos {{correctos}} trabajadores',
    uno: 'Cargamos {{correctos}} trabajador',
    cero: 'No cargamos trabajadores',
  },
  // activacion_seguimiento
  {
    variable: 'activados',
    de: 'de la planilla ya activaron su cuenta o fueron a una charla',
    uno: 'de la planilla ya activó su cuenta o fue a una charla',
  },
  // Aseguradora y NOVIT
  {
    variable: 'total',
    de: '{{total}} empresas activas',
    uno: '{{total}} empresa activa',
  },
  {
    variable: 'atrasados',
    de: '{{atrasados}} empresas necesitan seguimiento',
    uno: '{{atrasados}} empresa necesita seguimiento',
    cero: 'Ninguna empresa necesita seguimiento',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} pólizas SCTR vencen pronto',
    uno: '{{cantidad}} póliza SCTR vence pronto',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} empresas tienen una póliza',
    uno: '{{cantidad}} empresa tiene una póliza',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} correos no llegaron ayer',
    uno: '{{cantidad}} correo no llegó ayer',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} correos rebotaron o fallaron ayer',
    uno: '{{cantidad}} correo rebotó o falló ayer',
  },
  {
    variable: 'cantidad',
    de: 'Se enviaron {{cantidad}} correos',
    uno: 'Se envió {{cantidad}} correo',
    cero: 'No se enviaron correos',
  },
  { variable: 'total', de: '{{total}} empresas', uno: '{{total}} empresa' },
  {
    variable: 'activos',
    de: '{{activos}} trabajadores activos',
    uno: '{{activos}} trabajador activo',
  },
  {
    variable: 'aprobados',
    de: '{{aprobados}} cursos aprobados',
    uno: '{{aprobados}} curso aprobado',
  },
  // supervisor_practicas y empresa_practicas
  {
    variable: 'cantidad',
    de: 'Tienes {{cantidad}} prácticas en el puesto',
    uno: 'Tienes {{cantidad}} práctica en el puesto',
  },
  {
    variable: 'cantidad',
    de: '{{cantidad}} prácticas en el puesto esperan',
    uno: '{{cantidad}} práctica en el puesto espera',
  },
  // Plazos
  { variable: 'dias', de: 'en los próximos {{dias}} días', uno: 'hoy o mañana' },
  { variable: 'dias', de: '{{dias}} días', uno: '{{dias}} día' },
  { variable: 'minutos', de: '{{minutos}} minutos', uno: '{{minutos}} minuto' },
];

/**
 * El texto de una plantilla con sus frases en singular o en cero, según las cantidades. La pantalla de
 * plantillas recibe el texto ya dicho con las palabras de la marca: con `marca` también lo reconoce.
 */
export function concordar(
  texto: string,
  variables: Readonly<Record<string, string>>,
  marca?: MarcaPortal,
): string {
  let r = texto;
  for (const f of FRASES) {
    const n = variables[f.variable];
    const nueva = n === '1' ? f.uno : n === '0' ? f.cero : undefined;
    if (nueva === undefined) continue;
    r = r.replaceAll(f.de, () => nueva);
    if (marca !== undefined) {
      r = r.replaceAll(textoDeMarca(f.de, marca), () => textoDeMarca(nueva, marca));
    }
  }
  return r;
}

/** Rótulo de una cifra: «1 atrasado», «9 atrasados». */
const ROTULOS_UNO: Readonly<Record<string, string>> = {
  atrasados: 'atrasado',
  aprobados: 'aprobado',
  activados: 'activado',
  pendientes: 'pendiente',
  empresas: 'empresa',
  'cursos aprobados': 'curso aprobado',
  'correos enviados': 'correo enviado',
  'trabajadores activos': 'trabajador activo',
  'trabajadores atrasados': 'trabajador atrasado',
  'trabajadores con cursos vencidos': 'trabajador con cursos vencidos',
  'pólizas por vencer': 'póliza por vencer',
  'correos sin entregar': 'correo sin entregar',
  'certificados por vencer': 'certificado por vencer',
  'prácticas por registrar': 'práctica por registrar',
  'prácticas por atender': 'práctica por atender',
};

export const rotuloDeCifra = (cifra: string | undefined, rotulo: string): string =>
  cifra === '1' ? (ROTULOS_UNO[rotulo] ?? rotulo) : rotulo;
