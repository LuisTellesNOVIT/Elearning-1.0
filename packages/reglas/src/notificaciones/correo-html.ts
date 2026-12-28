/**
 * Diseño de los correos (T-135, aprobado por NOVIT el 24/12/2026). Lo usan la API al enviar y la web
 * en la vista previa, para que se vea lo mismo que llega. HTML con tablas y estilos en línea, que es
 * lo que respetan Gmail, Outlook y Apple Mail. Las variables siempre se escapan.
 */
import {
  CLAVE_MARCA_PREDETERMINADA,
  type MarcaPortal,
  enlaceConMarca,
  marcaPorClave,
  textoDeMarca,
} from '../marcas/index.js';
import { concordar, rotuloDeCifra } from './concordancia.js';

export type RolCorreo =
  'trabajador' | 'supervisor' | 'admin_empresa' | 'admin_aseguradora' | 'superadmin' | 'todos';

export type DisenoCorreo =
  | 'codigo'
  | 'curso'
  | 'avance'
  | 'cuenta'
  | 'ruta'
  | 'logro'
  | 'fecha'
  | 'resumen'
  | 'cifras'
  | 'cifra'
  | 'alerta'
  | 'encuesta'
  | 'archivo'
  | 'datos'
  | 'simple';

export interface CorreoParaArmar {
  clave: string;
  diseno: DisenoCorreo;
  saludo: boolean;
  asunto: string;
  mensaje: string;
  boton: string | null;
  variables: Readonly<Record<string, string>>;
  /** Origen público de la web: de ahí salen los logos y las fotos. */
  webOrigen: string;
  /** `aseguradora.clave` de quien lo recibe (T-172 #625). Sin ella, la marca predeterminada. */
  marca?: string | null;
}

export interface CorreoArmado {
  asunto: string;
  texto: string;
  html: string;
}

type Vars = Readonly<Record<string, string>>;

const VARIABLE = /\{\{(\w+)\}\}/g;
const LETRA = "font-family:Roboto,'Segoe UI',Helvetica,Arial,sans-serif;";

export function escaparCorreo(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Variables {{…}} de un texto, sin repetir. */
export function variablesDeCorreo(texto: string): string[] {
  return [...new Set([...texto.matchAll(VARIABLE)].map((m) => m[1] ?? ''))];
}

function valor(v: Vars, nombre: string): string {
  const x = v[nombre];
  if (x === undefined) throw new Error(`Falta la variable «${nombre}» de la plantilla.`);
  return x;
}

const plano = (texto: string, v: Vars): string =>
  texto.replace(VARIABLE, (_m, n: string) => valor(v, n));

const URL_WEB = /https?:\/\/[^\s<>"]+/g;

/**
 * Dato escapado. Una URL escrita dentro de un dato (p. ej. el contacto de un lead público) se lee, pero
 * no es un enlace: el espacio de ancho cero evita también que el programa de correo la active solo.
 */
const dato = (x: string): string =>
  escaparCorreo(x).replace(/(?:https?:\/\/|www\.)[^\s<>"]+/gi, (u) =>
    u.replace(/:\/\/|\./g, (s) => `${s}&#8203;`),
  );

const MESES = 'ENE FEB MAR ABR MAY JUN JUL AGO SEP OCT NOV DIC'.split(' ');

const TITULO_ALERTA: Readonly<Record<string, string>> = {
  activacion_alerta_identidad: 'Activación detenida por seguridad',
  integracion_caida: 'Una integración dejó de responder',
  correo_cambio_aviso: 'Hubo un cambio en tu cuenta',
  solicitud_rechazada: 'Solicitud no aprobada',
  solicitud_recordatorio: '48 horas esperando tu revisión',
  empresa_bajo_cumplimiento: 'Cumplimiento por debajo de lo definido',
};
const ALERTA_ROJA = new Set([
  'activacion_alerta_identidad',
  'integracion_caida',
  'correo_cambio_aviso',
]);

const TITULO_CIFRA: Readonly<Record<string, string>> = {
  supervisor_atrasados: 'trabajadores atrasados',
  obligatorios_vencidos: 'trabajadores con cursos vencidos',
  polizas_por_vencer: 'pólizas por vencer',
  correos_fallidos: 'correos sin entregar',
  supervisor_practicas: 'prácticas por registrar',
  empresa_practicas: 'prácticas por atender',
};

/** Piezas del correo con los colores y las palabras de la marca. */
function piezas(m: MarcaPortal) {
  const C = {
    primario: m.colores.primario,
    oscuro: m.colores.primarioOscuro,
    noche: m.colores.noche,
    claro: m.colores.claro,
    velo: m.colores.velo,
    texto: m.colores.texto,
    apoyo: m.colores.textoSecundario,
    exito: m.colores.exitoTexto,
    exitoFondo: m.colores.exitoFondo,
    ...m.correo,
  };
  const palabras = (t: string): string => textoDeMarca(t, m);

  /** Texto escapado, con cada variable en negrita. Solo el enlace propio del correo queda activo. */
  function enriquecido(texto: string, v: Vars): string {
    return escaparCorreo(texto)
      .replace(VARIABLE, (_m, n: string) => {
        if (n === 'enlace') {
          return escaparCorreo(valor(v, n)).replace(
            URL_WEB,
            (u) => `<a href="${u}" style="color:${C.oscuro};word-break:break-all">${u}</a>`,
          );
        }
        return `<strong>${dato(valor(v, n))}</strong>`;
      })
      .replaceAll('\n', '<br>');
  }

  const tabla = (estilo: string, dentro: string): string =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;${estilo}">${dentro}</table>`;

  const panel = (dentro: string, relleno = '16px 18px'): string =>
    tabla(
      `background:${C.velo};border-radius:14px;margin:4px 0 20px`,
      `<tr><td style="padding:${relleno};${LETRA}color:${C.texto}">${dentro}</td></tr>`,
    );

  const chico = (t: string, color: string = C.apoyo): string =>
    `<span style="font-size:13px;line-height:18px;color:${color}">${t}</span>`;

  /** Franja a todo el ancho, encima del título. */
  const franja = (fondo: string, dentro: string): string =>
    `<tr><td bgcolor="${fondo}" style="background:${fondo};padding:26px 28px;${LETRA}color:#ffffff">${dentro}</td></tr>`;

  const barra = (pct: number, color: string, fondo: string): string => {
    const n = Math.max(0, Math.min(100, Number.isFinite(pct) ? Math.round(pct) : 0));
    const celda = (w: number, c: string): string =>
      w === 0
        ? ''
        : `<td width="${w}%" bgcolor="${c}" style="background:${c};height:12px;font-size:0;line-height:12px;border-radius:8px">&nbsp;</td>`;
    return tabla(
      `background:${fondo};border-radius:8px`,
      `<tr>${celda(n, color)}${celda(100 - n, fondo)}</tr>`,
    );
  };

  const columnas = (
    xs: readonly (readonly [string | undefined, string])[],
    sobre: string,
  ): string =>
    tabla(
      '',
      `<tr>${xs
        .filter(([a]) => a !== undefined)
        .map(
          ([a, b]) =>
            `<td valign="top" style="${LETRA}color:inherit"><strong style="font-size:23px;line-height:28px">${escaparCorreo(a ?? '')}</strong><br>${chico(palabras(rotuloDeCifra(a, b)), sobre)}</td>`,
        )
        .join('')}</tr>`,
    );

  const filas = (xs: readonly (readonly [string, string | undefined])[]): string => {
    const hay = xs.filter((x): x is readonly [string, string] => x[1] !== undefined && x[1] !== '');
    return hay.length === 0
      ? ''
      : tabla(
          `border:1px solid ${C.borde};border-radius:14px;margin:4px 0 20px`,
          hay
            .map(
              ([a, b], i) =>
                `<tr><td style="padding:11px 16px;${LETRA}font-size:15px;color:${C.apoyo};${i > 0 ? `border-top:1px solid ${C.borde}` : ''}">${palabras(a)}</td><td align="right" style="padding:11px 16px;${LETRA}font-size:15px;font-weight:700;color:${C.texto};${i > 0 ? `border-top:1px solid ${C.borde}` : ''}">${dato(b)}</td></tr>`,
            )
            .join(''),
        );
  };

  /** Bloque propio de cada diseño: lo que va sobre el título y lo que va bajo el saludo. */
  function bloque(c: CorreoParaArmar, base: string): { arriba: string; dentro: string } {
    const v = c.variables;
    const e = (n: string): string => dato(v[n] ?? '');
    const nada = { arriba: '', dentro: '' };
    // La foto solo sale de la propia web; `imagen` es una ruta («/muestra/cursos/alt.jpg»).
    const foto = (alt: string): string => {
      const ruta = /^\/[\w./-]+$/.test(v.imagen ?? '') ? (v.imagen ?? null) : m.fotoCorreo;
      if (ruta === null) return '';
      return `<tr><td style="font-size:0;line-height:0"><img src="${base}${ruta}" width="600" alt="${alt}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>`;
    };
    switch (c.diseno) {
      case 'codigo': {
        const digitos = (v.codigo ?? '').replace(/\s/g, '');
        return {
          arriba: '',
          dentro: panel(
            `<div align="center" style="font-size:36px;line-height:46px;font-weight:900;letter-spacing:9px;text-align:center;color:${C.texto}">${escaparCorreo(digitos)}</div>`,
            '22px 10px',
          ),
        };
      }
      case 'curso':
      case 'avance': {
        const pct = v.avance === undefined ? null : Number(v.avance);
        return {
          arriba: foto(e('curso')),
          dentro:
            c.diseno === 'avance' && pct !== null
              ? panel(
                  `${tabla('', `<tr><td style="${LETRA}font-size:14px;color:${C.texto}">Tu avance</td><td align="right" style="${LETRA}font-size:14px;font-weight:700;color:${C.texto}">${e('avance')} %</td></tr>`)}<div style="height:8px;line-height:8px;font-size:0">&nbsp;</div>${barra(pct, C.primario, C.pista)}`,
                )
              : v.duracion !== undefined
                ? panel(
                    columnas(
                      [
                        [`${v.duracion} min`, 'de contenido'],
                        [v.nota_minima ?? '14', 'nota mínima'],
                      ],
                      C.apoyo,
                    ),
                  )
                : '',
        };
      }
      case 'cuenta':
        return { arriba: foto(''), dentro: '' };
      case 'ruta': {
        // `cursos`: títulos en orden, uno por línea.
        const cursos = (v.cursos ?? '').split('\n').filter((x) => x.trim() !== '');
        const lista = c.clave === 'ruta_completada';
        return {
          arriba: foto(e('ruta')),
          dentro:
            cursos.length === 0
              ? ''
              : panel(
                  tabla(
                    '',
                    cursos
                      .map(
                        (t, i) =>
                          `<tr><td width="38" valign="top" style="padding:7px 0;${LETRA}font-size:18px;font-weight:900;color:${lista ? C.exito : C.primario}">${lista ? '✓' : String(i + 1)}</td><td style="padding:7px 0;${LETRA}font-size:15px;line-height:20px;color:${C.texto}"><strong>${dato(t)}</strong><br>${chico(lista ? 'Aprobado' : i === 0 ? 'Empieza aquí' : 'Se abre al aprobar el anterior')}</td></tr>`,
                      )
                      .join(''),
                  ),
                ),
        };
      }
      case 'logro':
        return {
          arriba: franja(
            C.primario,
            tabla(
              'background:#ffffff;border-radius:6px',
              `<tr><td style="padding:9px">${tabla(
                `border:2px solid ${C.claro}`,
                `<tr><td align="center" style="padding:20px 14px;${LETRA}color:${C.texto};font-size:14px;line-height:21px">Certificado de aprobación<br><strong style="font-size:24px;line-height:32px">${e('nombre_completo') || e('nombre')}</strong><br><strong style="font-size:16px">${e('curso')}</strong><br>${v.vence_en === undefined ? '' : `Vigente hasta el ${e('vence_en')}<br>`}${v.nota === undefined ? '' : `<span style="display:inline-block;margin-top:12px;padding:8px 18px;border-radius:24px;background:${C.exitoFondo};color:${C.exito};font-size:20px;font-weight:900">Nota ${e('nota')}</span>`}</td></tr>`,
              )}</td></tr>`,
            ),
          ),
          dentro: '',
        };
      case 'fecha': {
        const f = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v.fecha_limite ?? v.vence_en ?? '');
        if (f === null) return nada;
        const vencido = c.clave === 'certificado_vencido';
        const tono = vencido ? '#B4303A' : C.primario;
        const que = v.curso ?? (v.poliza === undefined ? '' : `Póliza ${v.poliza}`);
        return {
          arriba: '',
          dentro: panel(
            tabla(
              '',
              `<tr><td width="84">${tabla(
                'background:#ffffff;border-radius:11px',
                `<tr><td align="center" bgcolor="${tono}" style="background:${tono};border-radius:11px 11px 0 0;padding:4px;${LETRA}font-size:13px;font-weight:700;color:#ffffff">${MESES[Number(f[2]) - 1] ?? ''} ${f[3] ?? ''}</td></tr><tr><td align="center" style="${LETRA}font-size:34px;line-height:46px;font-weight:900;color:${C.texto}">${f[1] ?? ''}</td></tr>`,
              )}</td><td style="padding-left:18px;${LETRA}font-size:16px;line-height:23px;color:${C.texto}"><strong>${dato(que)}</strong><br>${vencido ? 'Venció este día' : v.fecha_limite === undefined ? 'Fecha de vencimiento' : 'Último día para terminar'}</td></tr>`,
            ),
          ),
        };
      }
      case 'resumen': {
        const hechos: [string | undefined, string][] =
          c.clave === 'cartera_resumen'
            ? [
                [v.total, 'empresas'],
                [v.atrasados, 'por atender'],
              ]
            : c.clave === 'activacion_seguimiento'
              ? [
                  [v.activados, 'activados'],
                  [v.faltan, 'pendientes'],
                  [v.total, 'en planilla'],
                ]
              : [
                  [v.al_dia, 'al día'],
                  [v.atrasados, 'atrasados'],
                  [v.aprobados, 'aprobados'],
                ];
        return {
          arriba: franja(
            C.oscuro,
            `<strong style="font-size:60px;line-height:64px;letter-spacing:-2px">${e('porcentaje')} %</strong><br><span style="font-size:16px;line-height:24px">${c.clave === 'activacion_seguimiento' ? 'de activación' : c.clave === 'supervisor_resumen' ? 'del equipo al día' : 'de cumplimiento'}</span><div style="height:14px;line-height:14px;font-size:0">&nbsp;</div>${barra(Number(v.porcentaje), '#ffffff', C.pistaOscura)}<div style="height:16px;line-height:16px;font-size:0">&nbsp;</div>${columnas(hechos, C.apoyoOscuro)}`,
          ),
          dentro: '',
        };
      }
      case 'cifras':
        return {
          arriba: franja(
            C.oscuro,
            `<strong style="font-size:60px;line-height:64px;letter-spacing:-2px">${e('activos')}</strong><br><span style="font-size:16px;line-height:24px">${palabras(rotuloDeCifra(v.activos, 'trabajadores activos'))}</span><div style="height:18px;line-height:18px;font-size:0">&nbsp;</div>${columnas(
              [
                [v.total, 'empresas'],
                [v.aprobados, 'cursos aprobados'],
                [v.cantidad, 'correos enviados'],
              ],
              C.apoyoOscuro,
            )}`,
          ),
          dentro: '',
        };
      case 'cifra':
        return {
          arriba: franja(
            C.oscuro,
            `<strong style="font-size:60px;line-height:64px;letter-spacing:-2px">${e(v.atrasados === undefined ? 'cantidad' : 'atrasados')}</strong><br><span style="font-size:16px;line-height:24px">${palabras(rotuloDeCifra(v.atrasados ?? v.cantidad, TITULO_CIFRA[c.clave] ?? 'certificados por vencer'))}</span>`,
          ),
          dentro: '',
        };
      case 'alerta': {
        const roja = ALERTA_ROJA.has(c.clave);
        const [fondo, tinta] = roja ? ['#FDECEE', '#B4303A'] : ['#FFF3E0', '#9A4A07'];
        return {
          arriba: `<tr><td bgcolor="${fondo}" style="background:${fondo};padding:20px 28px">${tabla('', `<tr><td width="44" align="center" bgcolor="${tinta}" style="background:${tinta};border-radius:22px;height:44px;${LETRA}font-size:26px;font-weight:900;color:#ffffff">!</td><td style="padding-left:16px;${LETRA}font-size:17px;line-height:23px;font-weight:700;color:${tinta}">${TITULO_ALERTA[c.clave] ?? 'Necesita tu atención'}</td></tr>`)}</td></tr>`,
          dentro: '',
        };
      }
      case 'encuesta': {
        // Cada número abre la misma encuesta, sin elegir la respuesta por el trabajador.
        const url = /^https?:\/\/[^\s<>"]+$/.test(v.enlace ?? '')
          ? escaparCorreo(v.enlace ?? '')
          : null;
        const numero = (n: number): string => {
          const estilo = `display:block;background:#ffffff;border-radius:12px;line-height:50px;${LETRA}font-size:20px;font-weight:900;color:${C.oscuro};text-align:center`;
          return url === null
            ? `<div style="${estilo}">${String(n)}</div>`
            : `<a href="${url}" style="${estilo};text-decoration:none">${String(n)}</a>`;
        };
        return {
          arriba: '',
          dentro: panel(
            `${tabla('', `<tr>${[1, 2, 3, 4, 5].map((n) => `<td align="center" style="padding:0 4px">${numero(n)}</td>`).join('')}</tr>`)}${tabla('margin-top:8px', `<tr><td style="${LETRA}">${chico('Nada útil')}</td><td align="right" style="${LETRA}">${chico('Muy útil')}</td></tr>`)}`,
          ),
        };
      }
      case 'archivo':
        return {
          arriba: '',
          dentro:
            c.clave === 'importacion_lista'
              ? filas([
                  ['Cargados', v.correctos],
                  ['Con errores', v.errores],
                ])
              : filas([
                  [
                    'Archivo',
                    c.clave === 'importacion_fallida'
                      ? v.archivo
                      : c.clave === 'reporte_programado'
                        ? 'Reporte de avance'
                        : v.exportacion,
                  ],
                  ['Periodo', v.periodo],
                ]),
        };
      case 'datos':
        return {
          arriba: '',
          dentro:
            c.clave === 'solicitud_recibida'
              ? filas([
                  ['Trabajador', v.nombre],
                  ['Documento', v.documento],
                  ['Cargo', v.cargo],
                  ['Sede', v.sede],
                ])
              : filas([
                  ['Empresa', v.empresa],
                  ['Contacto', v.contacto],
                  ['Celular', v.celular],
                  ['Correo', v.correo],
                  ['Trabajadores', v.rango],
                ]),
        };
      case 'simple':
        return nada;
    }
  }

  return { C, enriquecido, tabla, chico, bloque };
}

/** Asunto, texto y HTML de un correo. Lanza si falta una variable del asunto o del mensaje. */
export function armarCorreo(correo: CorreoParaArmar): CorreoArmado {
  const m = marcaPorClave(correo.marca);
  const v =
    correo.variables.enlace === undefined
      ? correo.variables
      : {
          ...correo.variables,
          enlace: correo.variables.enlace
            .split('\n')
            .map((l) => enlaceConMarca(l, correo.webOrigen, m))
            .join('\n'),
        };
  const { C, enriquecido, tabla, chico, bloque } = piezas(m);
  const propia = m.clave === CLAVE_MARCA_PREDETERMINADA;
  // T-144 (#576): «1 curso», no «1 cursos».
  const c: CorreoParaArmar = {
    ...correo,
    variables: v,
    asunto: textoDeMarca(concordar(correo.asunto, v, m), m),
    mensaje: textoDeMarca(concordar(correo.mensaje, v, m), m),
    boton: correo.boton === null ? null : textoDeMarca(correo.boton, m),
  };
  const base = c.webOrigen.replace(/\/$/, '');
  const ingreso = `${base}/${m.clave}/ingresar`;
  const asunto = plano(c.asunto, v).replace(/\s*\n\s*/g, ' ');
  const saludo = c.saludo && (v.nombre ?? '') !== '' ? `Hola, ${v.nombre ?? ''}:` : 'Hola:';
  const enlaces = (v.enlace ?? '').split('\n').filter((x) => x.trim() !== '');
  const [unico] = enlaces;
  const conBoton =
    c.boton !== null && c.boton !== '' && enlaces.length === 1 && /^https?:\/\//.test(unico ?? '');
  const parrafos = c.mensaje.split(/\n{2,}/).filter((p) => p.trim() !== '');

  const texto = [
    saludo,
    ...(c.diseno === 'codigo' ? [`Tu código es ${v.codigo ?? ''}.`] : []),
    ...parrafos.map((p) => plano(p, v)),
    ...(enlaces.length > 0 && c.boton !== null
      ? [conBoton ? `${plano(c.boton, v)}: ${unico ?? ''}` : enlaces.join('\n')]
      : []),
    // El ingreso general es el de la marca predeterminada: las demás dicen cuál es el suyo.
    ...(propia ? [] : [`Ingresa en ${ingreso}`]),
    m.pie,
  ].join('\n\n');

  const { arriba, dentro } = bloque(c, base);
  const p = (h: string): string =>
    `<p style="margin:0 0 14px;${LETRA}font-size:16px;line-height:25px;color:${C.texto}">${h}</p>`;
  const accion = conBoton
    ? tabla(
        'margin:10px 0 4px',
        `<tr><td align="center" bgcolor="${C.primario}" style="background:${C.primario};border-radius:12px"><a href="${escaparCorreo(unico ?? '')}" style="display:block;padding:16px 20px;${LETRA}font-size:17px;line-height:22px;font-weight:700;color:#ffffff;text-decoration:none">${escaparCorreo(plano(c.boton ?? '', v))}</a></td></tr>`,
      )
    : enlaces.length > 0 && c.boton !== null
      ? enlaces.map((l) => p(enriquecido('{{enlace}}', { enlace: l }))).join('')
      : '';
  const logo =
    m.logo === null
      ? `<strong style="${LETRA}font-size:26px;line-height:32px;letter-spacing:1px;color:${C.primario}">${m.nombre}</strong>`
      : `<img src="${base}${m.logo.color}" width="140" alt="${m.nombre}" style="display:block;border:0;width:140px;height:auto">`;
  const pie = `${m.pie.replace(' · ', '<br>')}${propia ? '' : `<br><a href="${escaparCorreo(ingreso)}" style="color:${C.pie}">Ingresar a la ${m.nombrePortal}</a>`}`;
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${dato(asunto)}</title></head><body style="margin:0;padding:0;background:${C.fondo}"><div style="display:none;max-height:0;overflow:hidden">${dato(plano(parrafos[0] ?? '', v).slice(0, 140))}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.fondo}" style="background:${C.fondo}"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden"><tr><td style="padding:18px 28px">${tabla('', `<tr><td>${logo}</td><td align="right" style="${LETRA}">${chico(m.nombrePortal.replace(/ (\S+)$/, '<br>$1'))}</td></tr>`)}</td></tr>${arriba}<tr><td style="padding:28px 28px 30px"><h1 style="margin:0 0 16px;${LETRA}font-size:26px;line-height:32px;font-weight:900;color:${C.texto}">${dato(asunto)}</h1>${p(dato(saludo))}${dentro}${parrafos.map((x) => p(enriquecido(x, v))).join('')}${accion}</td></tr><tr><td bgcolor="${C.noche}" style="background:${C.noche};padding:20px 28px">${tabla('', `<tr><td style="${LETRA}">${chico(pie, C.pie)}</td><td align="right" width="90"><img src="${base}/marca/novit-logo-blanco.png" width="80" alt="NOVIT" style="display:block;border:0;width:80px;height:auto"></td></tr>`)}</td></tr></table></td></tr></table></body></html>`;
  return { asunto, texto, html };
}
