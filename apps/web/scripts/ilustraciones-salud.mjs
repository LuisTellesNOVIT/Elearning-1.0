/**
 * Ilustraciones propias de la Escuela de Salud (T-173 #626): `node apps/web/scripts/ilustraciones-salud.mjs`
 * escribe los SVG de `public/marca/sanna/`. No hay fotos de familias con licencia en el repositorio; si
 * SANNA entrega fotos, reemplazan a `familia.svg` (portada: tres generaciones de una familia peruana, en
 * casa y con luz natural) y a las cinco escenas (la misma familia en cada tema).
 *
 * Cada persona se dibuja de los hombros a la cabeza, con el centro de la cara en (0, 0).
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const TINTA = '#3A2A22';
const ELENCO = {
  mama: {
    piel: '#D99A70',
    sombra: '#C07F57',
    pelo: '#2E1D18',
    ropa: '#F2694D',
    oscura: '#D44F35',
    peinado: 'largo',
    cuello: 'v',
    aretes: '#FFC233',
  },
  papa: {
    piel: '#C68558',
    sombra: '#A96C43',
    pelo: '#221714',
    ropa: '#F7FBF8',
    oscura: '#D3E5DA',
    peinado: 'corto',
    cuello: 'camisa',
    barba: true,
  },
  abuela: {
    piel: '#DBA27C',
    sombra: '#C0855F',
    pelo: '#D8D5DC',
    ropa: '#7A63C9',
    oscura: '#5B45B0',
    peinado: 'mono',
    cuello: 'redondo',
    lentes: true,
    aretes: '#FFFFFF',
  },
  abuelo: {
    piel: '#CC9068',
    sombra: '#B0754E',
    pelo: '#BDBCC4',
    ropa: '#1B7F94',
    oscura: '#12606F',
    peinado: 'canas',
    cuello: 'camisa',
    bigote: true,
  },
  hija: {
    piel: '#D3936A',
    sombra: '#B97850',
    pelo: '#33201A',
    ropa: '#5FC6D6',
    oscura: '#2E98AA',
    peinado: 'coletas',
    cuello: 'redondo',
  },
  hijo: {
    piel: '#C98A5F',
    sombra: '#AD7048',
    pelo: '#261A16',
    ropa: '#35AD55',
    oscura: '#007A41',
    peinado: 'rulos',
    cuello: 'redondo',
  },
  joven: {
    piel: '#E0A982',
    sombra: '#C58D66',
    pelo: '#4A2B20',
    ropa: '#8F7AE0',
    oscura: '#6C55C4',
    peinado: 'media',
    cuello: 'redondo',
    cerrados: true,
  },
  bebe: {
    piel: '#DDA27A',
    sombra: '#C4875F',
    pelo: '#3A241C',
    ropa: '#FFFFFF',
    oscura: '#E3EFE8',
    peinado: 'pelusa',
    cuello: 'redondo',
    cerrados: true,
  },
};

const atras = {
  largo: (c) =>
    `<path fill="${c}" d="M0-58c-34 0-50 24-49 58 1 30-8 48-16 70 18 14 42 12 65 12s47 2 65-12C57 48 48 30 49 0 50-34 34-58 0-58z"/>`,
  media: (c) =>
    `<path fill="${c}" d="M0-58c-34 0-50 23-50 54 0 22-4 36-2 50 12 10 30 8 52 8s40 2 52-8c2-14-2-28-2-50 0-31-16-54-50-54z"/>`,
  mono: (c) =>
    `<g fill="${c}"><circle cy="-62" r="20"/><path d="M0-55c-32 0-46 20-46 48 0 14 4 26 10 34h72c6-8 10-20 10-34 0-28-14-48-46-48z"/></g>`,
  coletas: (c) =>
    `<g fill="${c}"><path d="M-38-24c-26-6-40 14-34 38 4 16 0 24-6 32 20 6 36-10 34-32z"/><path d="M38-24c26-6 40 14 34 38-4 16 0 24 6 32-20 6-36-10-34-32z"/><circle cy="-8" r="47"/></g><circle cx="-42" cy="-22" r="6" fill="#F2694D"/><circle cx="42" cy="-22" r="6" fill="#F2694D"/>`,
  rulos: (c) =>
    `<g fill="${c}"><circle cx="-34" cy="-22" r="20"/><circle cx="-14" cy="-40" r="20"/><circle cx="14" cy="-40" r="20"/><circle cx="34" cy="-22" r="20"/><circle cx="-40" cy="-2" r="13"/><circle cx="40" cy="-2" r="13"/></g>`,
};
const delante = {
  largo: 'M-41 4c-3-34 10-54 41-54s44 20 41 54c-6-14-14-24-24-32-14 8-34 14-46 14-6 5-10 11-12 18z',
  media: 'M-41 4c-3-34 10-54 41-54s44 20 41 54c-6-14-14-24-24-32-14 8-34 14-46 14-6 5-10 11-12 18z',
  mono: 'M-40 0c-3-30 10-49 40-49S43-30 40 0c-5-14-15-25-40-27-25 2-35 13-40 27z',
  coletas: 'M-40-2c-2-30 12-47 40-47S42-32 40-2c-8-8-16-18-20-26-4 8-32 16-44 14-7 2-12 6-16 12z',
  corto:
    'M-41-2c-6-36 12-54 38-54 10-6 40 0 42 24 5 8 5 20 2 30-3-10-7-18-12-24-20 2-42 0-52-6-8 6-14 16-18 30z',
  canas:
    'M-42 6c-8-24-3-46 16-53 14-9 38-9 52 0 19 7 24 29 16 53-2-12-6-21-11-28-14-8-48-8-62 0-5 7-9 16-11 28z',
  rulos:
    'M-41-2c-2-28 12-46 41-46S43-30 41-2c-4-10-9-17-15-22-8 5-16 3-22-3-8 6-18 6-25 1-9 4-16 12-20 24z',
  pelusa: 'M-30-32c6-16 44-20 58-2-10-4-18-4-24 0 0-6-6-8-10-6-8 0-16 2-24 8z',
};
const cuello = {
  v: (r) => `<path fill="${r.piel}" d="M-24 60 0 100 24 60c-8 6-40 6-48 0z"/>`,
  camisa: (r) =>
    `<path fill="${r.piel}" d="M-17 56 0 84l17-28z"/><path fill="${r.oscura}" d="m-20 55-15 17 18 25L0 81zM20 55l15 17-18 25L0 81z"/><path stroke="${r.oscura}" stroke-width="3" d="M0 86v140"/>`,
  redondo: (r) =>
    `<path fill="none" stroke="${r.oscura}" stroke-width="7" stroke-linecap="round" d="M-26 64c10 18 42 18 52 0"/>`,
};

function persona(quien, x, y, escala = 1, inclinar = 0, serio = false) {
  const r = ELENCO[quien];
  const giro = `rotate(${inclinar} 0 50)`;
  const pelo = atras[r.peinado]?.(r.pelo) ?? '';
  return `<g transform="translate(${x} ${y}) scale(${escala})">
${r.peinado === 'largo' ? `<g transform="${giro}">${pelo}</g>` : ''}
<path fill="${r.ropa}" d="M-94 330C-98 128-90 84-46 72c14-5 24-8 28-13h36c4 5 14 8 28 13 44 12 52 56 48 258z"/>
<path fill="${r.sombra}" d="M-17 30h34v32c0 13-34 13-34 0z"/>
${cuello[r.cuello](r)}
<g transform="${giro}">
${r.peinado === 'largo' ? '' : pelo}
<circle cx="-40" cy="4" r="9" fill="${r.sombra}"/><circle cx="40" cy="4" r="9" fill="${r.sombra}"/>
<path fill="${r.piel}" d="M0-48c-27 0-40 18-40 44 0 32 18 52 40 52S40 28 40-4C40-30 27-48 0-48z"/>
${r.barba ? `<path fill="${r.pelo}" d="M-40-4c-2 36 14 58 40 58S42 32 40-4c-4 14-9 20-17 19-8-6-38-6-46 0-8 1-13-5-17-19z"/>` : ''}
${r.barba ? '' : '<g fill="#F0644A" opacity=".2"><circle cx="-24" cy="13" r="8"/><circle cx="24" cy="13" r="8"/></g>'}
${
  r.cerrados
    ? `<path fill="none" stroke="${TINTA}" stroke-width="3" stroke-linecap="round" d="M-22 1c4 4 9 4 13 0M9 1c4 4 9 4 13 0"/>`
    : `<g fill="${TINTA}"><ellipse cx="-15" rx="3.8" ry="4.8"/><ellipse cx="15" rx="3.8" ry="4.8"/></g><g fill="#fff"><circle cx="-13.7" cy="-1.7" r="1.3"/><circle cx="16.3" cy="-1.7" r="1.3"/></g>`
}
<path fill="none" stroke="${r.peinado === 'mono' || r.peinado === 'canas' ? '#8E8A93' : r.pelo}" stroke-width="3.2" stroke-linecap="round" d="M-22-12c4-4 9-4 13-2M9-14c4-2 9-2 13 2"/>
<path fill="none" stroke="${r.sombra}" stroke-width="3" stroke-linecap="round" d="M0 1c-1 5-4 8-1 10"/>
${r.bigote ? `<path fill="${r.pelo}" d="M0 15c-6-4-17-2-21 6 8 3 16 1 21-2 5 3 13 5 21 2-4-8-15-10-21-6z"/>` : ''}
<path fill="${r.cerrados || serio ? 'none' : '#fff'}" stroke="${TINTA}" stroke-opacity=".6" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="${serio ? 'M-9 28c6-5 12-5 18 0' : r.cerrados ? 'M-9 23c6 5 12 5 18 0' : 'M-12 22c8 2 16 2 24 0-2 9-7 13-12 13s-10-4-12-13z'}"/>
${delante[r.peinado] ? `<path fill="${r.pelo}" d="${delante[r.peinado]}"/>` : ''}
${r.lentes ? '<g fill="none" stroke="#5B4A42" stroke-width="2.6"><circle cx="-15" cy="1" r="11.5"/><circle cx="15" cy="1" r="11.5"/><path d="M-3.5 0c2-2 5-2 7 0"/></g>' : ''}
${r.aretes ? `<g fill="${r.aretes}"><circle cx="-41" cy="16" r="4"/><circle cx="41" cy="16" r="4"/></g>` : ''}
</g></g>`;
}

/** Brazo de un solo trazo con la mano en la punta. */
const brazo = (quien, d, [mx, my], ancho = 36) =>
  `<path fill="none" stroke="${ELENCO[quien].oscura}" stroke-width="${ancho}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/><circle cx="${mx}" cy="${my}" r="${ancho * 0.44}" fill="${ELENCO[quien].piel}"/>`;

const hoja = (x, y, giro, color, escala = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${giro}) scale(${escala})"><path fill="${color}" d="M0 0C-34-30-34-84 0-130 34-84 34-30 0 0z"/><path fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round" d="M0-6v-104M0-40l14-14M0-60l-14-14M0-80l10-10"/></g>`;

const corazon = (x, y, s, color) =>
  `<path transform="translate(${x} ${y}) scale(${s})" fill="${color}" d="M0 30C-34 6-32-22-14-24-6-25-1-19 0-14c1-5 6-11 14-10C32-22 34 6 0 30z"/>`;

const svg = (ancho, alto, titulo, cuerpo) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${titulo}">${cuerpo}</svg>`
    .replace(/\n+/g, '')
    .concat('\n');

const familia = () => `
<circle cx="350" cy="306" r="250" fill="#FFC233"/>
<circle cx="350" cy="306" r="275" fill="none" stroke="#FFC233" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 20"/>
${hoja(104, 470, -24, '#007A41', 1.7)}${hoja(78, 520, -52, '#35AD55', 1.3)}${hoja(600, 470, 24, '#007A41', 1.8)}${hoja(626, 520, 52, '#35AD55', 1.3)}
${persona('abuelo', 166, 236, 1.1, 5)}${persona('abuela', 546, 250, 1.06, -6)}
${persona('papa', 288, 172, 1.22, 5)}${persona('mama', 424, 194, 1.18, -6)}
${brazo('abuelo', 'M98 372c6 62 36 96 96 104', [206, 476], 44)}${brazo('abuela', 'M612 384c-6 58-32 86-86 94', [514, 478], 42)}
${persona('hijo', 276, 396, 0.98, 5)}${persona('hija', 430, 408, 0.94, -5)}
`;

const planta = (x, y, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${hoja(0, 0, -34, '#35AD55', 0.8)}${hoja(0, 0, 34, '#35AD55', 0.8)}${hoja(0, 4, 0, '#007A41', 0.95)}<path fill="#fff" d="M-34-4h68l-8 58h-52z"/><path fill="#1C1C1C" opacity=".07" d="M-34-4h68l-2 13h-64z"/></g>`;

const escenas = {
  // Papá se mide la presión en la mesa.
  corazon: `<path fill="#FFD3C8" d="M44 250C20 120 120 34 262 40s238 90 214 214-96 146-218 146S62 366 44 250z"/>
${corazon(112, 104, 1.3, '#F2694D')}${corazon(420, 92, 0.9, '#F7977F')}${persona('papa', 236, 172, 1.22, 4)}
<path fill="#A5431F" d="M0 372h520v48H0z"/><path fill="#8A3517" d="M0 372h520v10H0z"/>
${brazo('papa', 'M138 308c-14 34 0 48 44 46h74', [276, 353], 42)}
<path fill="#2F6F8F" d="M196 330h46v46h-46z"/><path fill="none" stroke="#24566F" stroke-width="5" stroke-linecap="round" d="M242 362c34 14 50 14 76 0"/>
<rect x="312" y="292" width="124" height="82" rx="14" fill="#fff"/><rect x="326" y="306" width="68" height="42" rx="7" fill="#DDF3E6"/><path fill="none" stroke="#007A41" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="M333 330h12l7-14 9 22 7-12h18"/>${corazon(415, 326, 0.42, '#F2694D')}<rect x="326" y="356" width="44" height="7" rx="3.5" fill="#D9E5DE"/>`,
  // Mamá con su bebé y su hija.
  hijos: `<path fill="#FFE49B" d="M36 236C30 110 130 30 270 38s226 92 208 220-104 142-226 142S42 352 36 236z"/>
<circle cx="426" cy="104" r="34" fill="#FFC233"/><g stroke="#FFC233" stroke-width="7" stroke-linecap="round"><path d="M426 50v-12M480 104h12M464 66l9-9M388 66l-9-9"/></g>
${persona('hija', 118, 252, 0.98, 6)}${persona('mama', 286, 166, 1.2, -8)}
<g transform="rotate(-12 262 340)"><path fill="#fff" d="M168 330c0-46 40-62 96-62 74 0 128 26 128 66 0 44-54 62-124 62s-100-22-100-66z"/><path fill="#DDEFE5" d="M210 390c40 10 130 8 168-28-18 32-60 42-110 42-24 0-44-4-58-14z"/></g>
${persona('bebe', 216, 326, 0.8, -18).replace(/<path fill="#FFFFFF" d="M-94[^>]+>/, '')}
${brazo('mama', 'M396 300c22 66-20 96-128 88', [254, 386], 42)}`,
  // Una pausa con los ojos cerrados.
  mente: `<path fill="#DCD3FA" d="M42 242C26 112 128 36 268 40s224 86 212 212-98 148-222 148S54 358 42 242z"/>
<path fill="#FFC233" d="M424 66a42 42 0 1 0 28 72 36 36 0 0 1-28-72z"/><g fill="#fff"><circle cx="104" cy="112" r="5"/><circle cx="138" cy="76" r="4"/><circle cx="372" cy="72" r="4"/><circle cx="82" cy="164" r="3.5"/></g>
${persona('joven', 262, 176, 1.24, -4)}${planta(92, 352, 0.95)}
${brazo('joven', 'M160 322c0 50 34 62 78 58', [246, 379], 40)}${brazo('joven', 'M364 322c0 50-34 62-78 58', [280, 379], 40)}
<path fill="#fff" d="M236 334h54v34c0 18-54 18-54 0z"/><path fill="none" stroke="#fff" stroke-width="7" d="M290 342c18-2 18 20 0 18"/><path fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" d="M254 324c-6-8 6-12 0-20M272 324c-6-8 6-12 0-20"/>`,
  // Los abuelos, tomados del brazo.
  mayor: `<path fill="#BFE4EC" d="M38 246C24 112 126 34 262 38s232 88 216 214-100 148-220 148S52 372 38 246z"/>
<path fill="#fff" d="M352 92c4-24 40-24 46-4 20-4 30 26 8 30h-54c-22 0-22-26 0-26z"/><path fill="#fff" opacity=".7" d="M72 142c3-18 30-18 34-3 15-3 22 20 6 23H72c-16 0-16-20 0-20z"/>
${planta(438, 356, 0.9)}${persona('abuelo', 180, 172, 1.18, 6)}${persona('abuela', 318, 200, 1.12, -8)}
${brazo('abuelo', 'M82 316c-4 56 30 76 104 70', [196, 385], 44)}${brazo('abuela', 'M412 338c4 40-40 54-164 46', [240, 382], 40)}`,
  // Mamá revisa el calendario de controles.
  deteccion: `<path fill="#FBCFE0" d="M40 240C30 108 126 32 266 38s230 92 212 216-94 146-222 146S50 362 40 240z"/>
${persona('mama', 176, 176, 1.22, 5)}
<g transform="rotate(5 366 250)"><rect x="282" y="138" width="176" height="196" rx="18" fill="#fff"/><path fill="#B02A66" d="M282 156a18 18 0 0 1 18-18h140a18 18 0 0 1 18 18v24H282z"/><g stroke="#7E1947" stroke-width="8" stroke-linecap="round"><path d="M322 128v22M418 128v22"/></g>
${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => `<rect x="${300 + (i % 4) * 37}" y="${198 + Math.floor(i / 4) * 42}" width="28" height="30" rx="7" fill="${[1, 6].includes(i) ? '#DDF3E6' : i === 11 ? '#FFC233' : '#F6EEF2'}"/>`).join('')}
<path fill="none" stroke="#007A41" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" d="m344 213 5 6 9-11M381 255l5 6 9-11"/></g>
${brazo('mama', 'M72 322c-6 56 60 74 178 24', [262, 339], 42)}`,
  // La abuela revisa su azúcar junto a la fruta.
  diabetes: `<path fill="#FFE0B8" d="M42 246C22 114 124 36 264 40s232 86 214 214-98 146-220 146S56 366 42 246z"/>
${persona('abuela', 220, 186, 1.2, 4)}<path fill="#1B7F94" d="M0 372h520v48H0z"/><path fill="#12606F" d="M0 372h520v10H0z"/>
${brazo('abuela', 'M118 322c-10 36 20 44 104 34', [240, 353], 42)}
<rect x="262" y="286" width="66" height="92" rx="16" fill="#fff"/><rect x="273" y="298" width="44" height="32" rx="6" fill="#DDF3E6"/><path fill="#F2694D" d="M295 304c7 9 9 12 9 16a9 9 0 0 1-18 0c0-4 2-7 9-16z"/><circle cx="295" cy="350" r="9" fill="#D9E5DE"/>
<path fill="#F2694D" d="M404 304c24-14 46 4 42 32-3 22-20 38-42 32-22 6-39-10-42-32-4-28 18-46 42-32z"/><path fill="none" stroke="#6B3A1E" stroke-width="6" stroke-linecap="round" d="M404 306c0-10 3-18 9-24"/><path fill="#35AD55" d="M412 288c8-14 24-16 32-10-4 12-20 18-32 10z"/>`,
  // Reconocer la señal y llamar.
  infarto: `<path fill="#FFD0CC" d="M38 244C26 112 126 34 266 38s230 90 214 216-96 146-222 146S50 364 38 244z"/>
<g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M28 132h84l16-38 26 76 18-38h36M400 236h26l12-26 18 50 12-24h28"/></g>
${persona('abuelo', 178, 208, 1.16, -5, true)}${brazo('abuelo', 'M82 352c0 40 40 38 92 0', [186, 344], 42)}
${persona('mama', 350, 180, 1.18, 5, true)}${brazo('mama', 'M452 312c28 34 6 26-34-52', [414, 246], 40)}
<rect x="396" y="168" width="34" height="68" rx="8" transform="rotate(12 413 202)" fill="#1C1C1C"/><path fill="none" stroke="#C93F24" stroke-width="6" stroke-linecap="round" d="M446 158c10 10 13 22 11 36M466 142c15 17 20 36 16 58"/>`,
};

const destino = new URL('../public/marca/sanna/', import.meta.url);
mkdirSync(destino, { recursive: true });
const guardar = (nombre, contenido) => {
  writeFileSync(new URL(`${nombre}.svg`, destino), contenido);
};
guardar('familia', svg(700, 580, 'Una familia de tres generaciones, junta y sonriente', familia()));
const TITULOS = {
  corazon: 'Un hombre se mide la presión en casa',
  hijos: 'Una madre con su bebé en brazos y su hija al lado',
  mente: 'Una joven toma una pausa con una taza en las manos',
  mayor: 'Una pareja de adultos mayores, del brazo',
  deteccion: 'Una mujer revisa el calendario de sus controles',
  diabetes: 'Una mujer mayor revisa su azúcar en casa',
  infarto: 'Una mujer llama por teléfono para pedir ayuda para un hombre mayor',
};
for (const [tema, cuerpo] of Object.entries(escenas))
  guardar(tema, svg(520, 420, TITULOS[tema], cuerpo));
