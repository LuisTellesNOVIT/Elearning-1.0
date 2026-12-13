/**
 * Contenido de las lecciones para el reproductor (HU-T05, #65): archivos guardados en el
 * almacenamiento local de la API de la e2e (ARCHIVOS_DRIVER=local, carpeta DIRECTORIO_ARCHIVOS) y
 * sus filas de recurso, subtítulo y paquete SCORM, creadas como dueño de las tablas.
 *
 * El video es un WAV (PCM) generado aquí: el reproductor lo carga en <video> igual que un MP4, sin
 * depender del video de muestra de #164 (0 bytes) ni de códecs propietarios en Chromium.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { bd } from './datos.js';
import { CARPETA_LOCAL } from './rutas.js';

/** Carpeta del almacenamiento local de la API en la e2e (ARCHIVOS_LOCAL_DIRECTORIO). */
export const DIRECTORIO_ARCHIVOS = join(CARPETA_LOCAL, 'archivos-api');

/** Guarda un archivo como lo haría AlmacenLocal: el contenido y su `.meta.json`. */
export async function guardarArchivo(
  clave: string,
  contenido: Uint8Array,
  tipoContenido: string,
): Promise<void> {
  const ruta = join(DIRECTORIO_ARCHIVOS, clave);
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(ruta, contenido);
  await writeFile(`${ruta}.meta.json`, JSON.stringify({ tipoContenido }));
}

const wavs = new Map<number, Buffer>();

/** Audio WAV PCM de 8 kHz, mono y 8 bits, en silencio, de `segundos` de duración. */
export function wav(segundos: number): Buffer {
  const guardado = wavs.get(segundos);
  if (guardado) return guardado;
  const muestras = 8000 * segundos;
  const b = Buffer.alloc(44 + muestras, 128);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + muestras, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(muestras, 40);
  wavs.set(segundos, b);
  return b;
}

/** PDF de `paginas` páginas con «<titulo> · Página n» en cada una. */
export function pdf(paginas: number, titulo: string): Buffer {
  const objetos: string[] = [];
  const kids = Array.from({ length: paginas }, (_, i) => `${3 + i * 2} 0 R`).join(' ');
  objetos.push('<< /Type /Catalog /Pages 2 0 R >>');
  objetos.push(`<< /Type /Pages /Kids [${kids}] /Count ${paginas} >>`);
  const fuente = 3 + paginas * 2;
  for (let i = 1; i <= paginas; i += 1) {
    const texto = `BT /F1 28 Tf 60 700 Td (${titulo} - Pagina ${i}) Tj ET`;
    objetos.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + (i - 1) * 2} 0 R /Resources << /Font << /F1 ${fuente} 0 R >> >> >>`,
    );
    objetos.push(`<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`);
  }
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let salida = '%PDF-1.4\n';
  const posiciones: number[] = [];
  objetos.forEach((o, i) => {
    posiciones.push(Buffer.byteLength(salida, 'latin1'));
    salida += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(salida, 'latin1');
  salida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const p of posiciones) salida += `${String(p).padStart(10, '0')} 00000 n \n`;
  salida += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(salida, 'latin1');
}

/** Recurso del almacenamiento con su archivo guardado. */
export async function crearRecurso(d: {
  empresa: string | null;
  tipo: 'video' | 'pdf' | 'imagen' | 'scorm' | 'otro';
  mime: string;
  nombre: string;
  contenido: Uint8Array;
  /** Tipo con el que la API sirve el archivo (por defecto, `mime`). */
  tipoContenido?: string;
  duracion_seg?: number;
}): Promise<{ id: string; clave: string }> {
  const clave = `cursos/e2e/${randomUUID()}/${d.nombre}`;
  await guardarArchivo(clave, d.contenido, d.tipoContenido ?? d.mime);
  const r = await bd().recurso.create({
    data: {
      empresa_id: d.empresa,
      tipo: d.tipo,
      s3_key: clave,
      nombre: d.nombre,
      mime: d.mime,
      bytes: d.contenido.byteLength,
      duracion_seg: d.duracion_seg ?? null,
    },
  });
  return { id: r.id, clave };
}

/** Video de `segundos` de duración (WAV servido como audio/wav) para una lección. */
export const crearVideo = (empresa: string | null, nombre: string, segundos: number) =>
  crearRecurso({
    empresa,
    tipo: 'video',
    mime: 'video/mp4',
    tipoContenido: 'audio/wav',
    nombre,
    contenido: wav(segundos),
    duracion_seg: segundos,
  });

/** Cambia el tipo y el contenido de una lección creada por `crearCurso` (que son de texto). */
export async function convertirLeccion(
  leccion: string,
  d: {
    tipo: 'video' | 'pdf' | 'presentacion' | 'texto' | 'scorm' | 'enlace';
    titulo?: string;
    recurso_id?: string;
    url?: string;
    contenido_texto?: string;
  },
): Promise<void> {
  await bd().leccion.update({
    where: { id: leccion },
    data: {
      tipo: d.tipo,
      ...(d.titulo === undefined ? {} : { titulo: d.titulo }),
      recurso_id: d.recurso_id ?? null,
      url: d.url ?? null,
      contenido_texto: d.tipo === 'texto' ? (d.contenido_texto ?? 'Contenido de prueba.') : null,
    },
  });
}

/** Subtítulo WebVTT de un video (decisión #47: español y quechua). */
export async function crearSubtitulo(
  recurso: { id: string; clave: string },
  idioma: 'es' | 'qu',
  linea: string,
): Promise<void> {
  const clave = `${recurso.clave}.${idioma}.vtt`;
  await guardarArchivo(
    clave,
    Buffer.from(`WEBVTT\n\n00:00.000 --> 00:05.000\n${linea}\n`),
    'text/vtt; charset=utf-8',
  );
  await bd().subtitulo.create({
    data: { recurso_id: recurso.id, idioma, vtt_key: clave, transcripcion: linea },
  });
}

/**
 * Paquete SCORM de prueba, ya procesado («listo»). Su index.html busca la API como lo indica ADL
 * (`API` o `API_1484_11` en su ventana y luego en las de arriba; T-19 #184: el contenido corre
 * aislado y la API la instala en su propia ventana el entorno que inyecta la API): «Avanzar a la
 * mitad» guarda la ubicación y confirma (Commit); «Terminar con 100» registra el puntaje 100, lo
 * marca completado y cierra. Con `html`, el index.html es ese.
 */
export async function crearScorm(
  empresa: string | null,
  version: '1.2' | '2004',
  html: string = paginaScorm(version),
): Promise<{ recurso: string; paquete: string }> {
  const zip = await crearRecurso({
    empresa,
    tipo: 'scorm',
    mime: 'application/zip',
    nombre: `paquete-${version}.zip`,
    contenido: Buffer.from('PK'),
  });
  const paquete = await bd().paqueteScorm.create({
    data: {
      recurso_id: zip.id,
      version_scorm: version === '1.2' ? 'v1_2' : 'v2004',
      punto_entrada: 'index.html',
      estado: 'listo',
    },
  });
  await guardarArchivo(
    `scorm/${paquete.id}/index.html`,
    Buffer.from(html),
    'text/html; charset=utf-8',
  );
  return { recurso: zip.id, paquete: paquete.id };
}

function paginaScorm(version: '1.2' | '2004'): string {
  const v12 = version === '1.2';
  const nombreApi = v12 ? 'API' : 'API_1484_11';
  const ini = v12 ? 'LMSInitialize' : 'Initialize';
  const get = v12 ? 'LMSGetValue' : 'GetValue';
  const set = v12 ? 'LMSSetValue' : 'SetValue';
  const commit = v12 ? 'LMSCommit' : 'Commit';
  const fin = v12 ? 'LMSFinish' : 'Terminate';
  const ubicacion = v12 ? 'cmi.core.lesson_location' : 'cmi.location';
  const puntaje = v12 ? 'cmi.core.score.raw' : 'cmi.score.raw';
  const terminar = v12
    ? `api.${set}('cmi.core.lesson_status', 'completed');`
    : `api.${set}('cmi.completion_status', 'completed'); api.${set}('cmi.success_status', 'passed');`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Paquete SCORM ${version}</title></head>
<body>
<h1>Paquete SCORM ${version}</h1>
<p id="estado">Cargando…</p>
<button id="mitad" type="button">Avanzar a la mitad</button>
<button id="terminar" type="button">Terminar con 100</button>
<script>
  function buscarApi(w) {
    for (var n = 0; w && n < 10; n++) {
      try {
        if (w.${nombreApi}) return w.${nombreApi};
      } catch (e) {}
      if (w.parent === w) break;
      w = w.parent;
    }
    return null;
  }
  var api = buscarApi(window);
  api.${ini}('');
  var lugar = api.${get}('${ubicacion}');
  document.getElementById('estado').textContent = lugar ? 'Retomado en: ' + lugar : 'Inicio del paquete';
  document.getElementById('mitad').onclick = function () {
    api.${set}('${ubicacion}', 'mitad');
    api.${set}('cmi.suspend_data', 'pantalla=5');
    api.${commit}('');
    document.getElementById('estado').textContent = 'Guardado en: mitad';
  };
  document.getElementById('terminar').onclick = function () {
    api.${set}('${puntaje}', '100');
    ${terminar}
    api.${commit}('');
    api.${fin}('');
    document.getElementById('estado').textContent = 'Paquete terminado';
  };
</script>
</body></html>
`;
}
