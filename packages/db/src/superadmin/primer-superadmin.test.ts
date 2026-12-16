import { describe, expect, it } from 'vitest';
import { enlaceInvitacion, hashToken } from '../invitacion.js';
import {
  analizarArgumentos,
  AYUDA,
  ErrorPrimerSuperadmin,
  hostDeLaBase,
  MENSAJE_REEMITIR_SOLO_WEB,
  MENSAJE_WEB_ORIGEN,
  normalizarWebOrigen,
  ocultarSecretos,
  validarDatosPrimerSuperadmin,
  validarReemision,
} from './primer-superadmin.js';

// T-46 (#313): validación de argumentos del comando del primer superadmin, sin base de datos.

const ARGV = [
  '--',
  '--tipo-documento',
  'dni',
  '--documento',
  ' 40123456 ',
  '--nombres',
  'Carla',
  '--apellido-paterno',
  'Medina',
  '--apellido-materno=Soto',
  '--correo',
  'Carla.Medina@Novit.pe',
  '--web-origen',
  'https://novit-learning.vercel.app/',
];

function errores(fn: () => unknown): readonly string[] {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorPrimerSuperadmin);
    return (e as ErrorPrimerSuperadmin).errores;
  }
  throw new Error('Se esperaba un ErrorPrimerSuperadmin');
}

describe('T-46 · argumentos del comando crear-superadmin', () => {
  it('lee --clave valor y --clave=valor, e ignora el «--» de pnpm', () => {
    const { valores, ayuda } = analizarArgumentos(ARGV);
    expect(ayuda).toBe(false);
    expect(valores).toMatchObject({
      'tipo-documento': 'dni',
      'apellido-materno': 'Soto',
      'web-origen': 'https://novit-learning.vercel.app/',
    });
  });

  it('rechaza argumentos desconocidos, repetidos o sin valor', () => {
    expect(
      errores(() => analizarArgumentos(['--rol', 'admin', '--documento', '1', '--documento', '2'])),
    ).toEqual(['Argumento no reconocido: «--rol».', '--documento está repetido.']);
    expect(errores(() => analizarArgumentos(['--correo']))).toEqual([
      'Falta el valor de --correo.',
    ]);
    expect(errores(() => analizarArgumentos(['suelto']))).toEqual([
      'Argumento no reconocido: «suelto».',
    ]);
  });

  it('--ayuda pide la ayuda', () => {
    expect(analizarArgumentos(['--ayuda']).ayuda).toBe(true);
  });
});

describe('T-46 · validación como el alta de usuarios (RN-USR-01, RN-USR-02, RN-USR-03)', () => {
  it('normaliza documento, nombres, correo en minúscula y el origen de la web', () => {
    const datos = validarDatosPrimerSuperadmin(analizarArgumentos(ARGV).valores);
    expect(datos).toEqual({
      tipo_documento: 'dni',
      nro_documento: '40123456',
      nombres: 'Carla',
      apellido_paterno: 'Medina',
      apellido_materno: 'Soto',
      email: 'carla.medina@novit.pe',
      web_origen: 'https://novit-learning.vercel.app',
    });
  });

  it('sin datos obligatorios se niega y los lista todos', () => {
    expect(errores(() => validarDatosPrimerSuperadmin({}))).toEqual([
      'Falta --tipo-documento.',
      'Falta --documento.',
      'Falta --nombres.',
      'Falta --apellido-paterno.',
      'Falta --correo.',
      'Falta --web-origen.',
    ]);
  });

  it('RN-USR-01 y RN-USR-03: DNI de 8 dígitos y correo válido, con los mensajes del alta', () => {
    const { valores } = analizarArgumentos(ARGV);
    const e = errores(() =>
      validarDatosPrimerSuperadmin({
        ...valores,
        documento: '4012345',
        correo: 'carla@novit',
        'tipo-documento': 'dni',
      }),
    );
    expect(e).toEqual([
      '--documento: Ingresa un DNI de 8 dígitos.',
      '--correo: Ingresa un correo válido.',
    ]);
    expect(
      errores(() => validarDatosPrimerSuperadmin({ ...valores, 'tipo-documento': 'ruc' })),
    ).toEqual(['--tipo-documento: El tipo de documento debe ser dni, ce, pasaporte.']);
    expect(
      errores(() => validarDatosPrimerSuperadmin({ ...valores, nombres: 'C4rla' }))[0],
    ).toMatch(/^--nombres: /);
  });

  it('--web-origen exige https sin ruta (http solo en localhost)', () => {
    expect(normalizarWebOrigen('https://novit-learning.vercel.app')).toBe(
      'https://novit-learning.vercel.app',
    );
    expect(normalizarWebOrigen('http://localhost:3000/')).toBe('http://localhost:3000');
    for (const malo of [
      'http://novit-learning.vercel.app',
      'https://novit-learning.vercel.app/activar',
      'https://x:y@novit-learning.vercel.app',
      'novit-learning.vercel.app',
    ]) {
      expect(normalizarWebOrigen(malo)).toBeNull();
    }
    const { valores } = analizarArgumentos(ARGV);
    expect(
      errores(() => validarDatosPrimerSuperadmin({ ...valores, 'web-origen': 'ftp://x' })),
    ).toEqual([`--web-origen: ${MENSAJE_WEB_ORIGEN}`]);
  });
});

describe('T-46 · nunca muestra el DATABASE_URL', () => {
  const URL_BASE =
    'postgresql://duenio:Cl4veSecreta@ep-prod-1.us-east-1.aws.neon.tech/novit?sslmode=require';

  it('quita la URL completa, la clave y cualquier credencial postgresql://', () => {
    const texto = `falló ${URL_BASE}; clave Cl4veSecreta; otra postgres://a:b@h/d`;
    const limpio = ocultarSecretos(texto, URL_BASE);
    expect(limpio).not.toContain('Cl4veSecreta');
    expect(limpio).not.toContain('duenio');
    expect(limpio).not.toContain('a:b@');
    expect(limpio).toContain('[DATABASE_URL omitido]');
  });

  it('muestra solo el host', () => {
    expect(hostDeLaBase(URL_BASE)).toBe('ep-prod-1.us-east-1.aws.neon.tech');
    expect(hostDeLaBase('no-es-url')).toBe('(URL inválida)');
  });
});

describe('T-46 · invitación compartida con la API (decisión #115)', () => {
  it('el enlace es /activar/{token} y se guarda solo el SHA-256', () => {
    expect(enlaceInvitacion('https://novit-learning.vercel.app/', 'abc')).toBe(
      'https://novit-learning.vercel.app/activar/abc',
    );
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('P-171 · --reemitir (T-67 #387)', () => {
  it('--reemitir es una opción sin valor', () => {
    const r = analizarArgumentos(['--', '--reemitir', '--web-origen', 'https://x.pe']);
    expect(r.reemitir).toBe(true);
    expect(r.valores).toEqual({ 'web-origen': 'https://x.pe' });
    expect(analizarArgumentos(ARGV).reemitir).toBe(false);
    expect(errores(() => analizarArgumentos(['--reemitir=si']))).toEqual([
      '--reemitir no lleva valor.',
    ]);
    expect(errores(() => analizarArgumentos(['--reemitir', '--reemitir']))).toEqual([
      '--reemitir está repetido.',
    ]);
  });

  it('solo acepta --web-origen: no cambia los datos de la persona', () => {
    expect(validarReemision({ 'web-origen': 'https://novit-learning.vercel.app/' })).toEqual({
      web_origen: 'https://novit-learning.vercel.app',
    });
    expect(
      errores(() => validarReemision({ correo: 'otra@novit.pe', 'web-origen': 'https://x.pe' })),
    ).toEqual([MENSAJE_REEMITIR_SOLO_WEB]);
    expect(errores(() => validarReemision({}))).toEqual(['Falta --web-origen.']);
    expect(errores(() => validarReemision({ 'web-origen': 'http://x.pe' }))).toEqual([
      `--web-origen: ${MENSAJE_WEB_ORIGEN}`,
    ]);
  });

  it('la ayuda explica --reemitir', () => {
    expect(AYUDA).toContain('--reemitir');
  });
});
