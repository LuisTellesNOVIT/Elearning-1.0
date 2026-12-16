import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarConfiguracion, MENSAJE_CONTROLES_PRUEBA } from '../configuracion/configuracion.js';
import { ErrorProveedorCorreo } from '../infraestructura/correo/servicio-correo.js';
import { ErrorProveedorWhatsapp } from '../infraestructura/whatsapp/servicio-whatsapp.js';
import { ColasControladas } from './colas-controladas.js';
import { exigirControlesDePrueba } from './controles-prueba.js';
import { ProveedoresControlables } from './proveedores-controlables.js';
import { RelojControlable } from './reloj-controlable.js';

const lima = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-05:00`);

describe('T-55 (#374) · el reloj y los proveedores controlables solo existen en local', () => {
  it('la configuración acepta CONTROLES_PRUEBA=1 solo con APP_ENTORNO=local', () => {
    expect(cargarConfiguracion({ CONTROLES_PRUEBA: '1' }).CONTROLES_PRUEBA).toBe('1');
    expect(
      cargarConfiguracion({ CONTROLES_PRUEBA: '1', APP_ENTORNO: 'local' }).CONTROLES_PRUEBA,
    ).toBe('1');
  });

  it('con APP_ENTORNO=pruebas o produccion la configuración se niega a arrancar', () => {
    for (const APP_ENTORNO of ['pruebas', 'produccion'] as const) {
      expect(() => cargarConfiguracion({ CONTROLES_PRUEBA: '1', APP_ENTORNO })).toThrow(
        MENSAJE_CONTROLES_PRUEBA,
      );
    }
  });

  it('en Vercel se niega aunque sea el ambiente de calidad (APP_ENTORNO=pruebas, CODIGOS_FIJOS=1)', () => {
    const calidad = {
      VERCEL: '1',
      VERCEL_ENV: 'production',
      APP_ENTORNO: 'pruebas',
      CODIGOS_FIJOS: '1',
      COLAS_DRIVER: 'vercel',
      ARCHIVOS_DRIVER: 'vercel',
      CORREO_DRIVER: 'local',
      JWT_SECRETO: 'j'.repeat(32),
      TOTP_CLAVE_CIFRADO: 't'.repeat(32),
    };
    expect(() => cargarConfiguracion(calidad)).not.toThrow();
    expect(() => cargarConfiguracion({ ...calidad, CONTROLES_PRUEBA: '1' })).toThrow(
      MENSAJE_CONTROLES_PRUEBA,
    );
  });

  it('la API controlada exige CONTROLES_PRUEBA=1, APP_ENTORNO=local, fuera de Vercel y con canal IPC', () => {
    const local = {
      APP_ENTORNO: 'local' as const,
      CONTROLES_PRUEBA: '1' as const,
      VERCEL: undefined,
    };
    expect(() => {
      exigirControlesDePrueba(local, true);
    }).not.toThrow();
    expect(() => {
      exigirControlesDePrueba({ ...local, CONTROLES_PRUEBA: undefined }, true);
    }).toThrow(/exige CONTROLES_PRUEBA=1/);
    expect(() => {
      exigirControlesDePrueba({ ...local, CONTROLES_PRUEBA: '0' }, true);
    }).toThrow(/exige CONTROLES_PRUEBA=1/);
    for (const APP_ENTORNO of ['pruebas', 'produccion'] as const) {
      expect(() => {
        exigirControlesDePrueba({ ...local, APP_ENTORNO }, true);
      }).toThrow(MENSAJE_CONTROLES_PRUEBA);
    }
    expect(() => {
      exigirControlesDePrueba({ ...local, VERCEL: '1' }, true);
    }).toThrow(MENSAJE_CONTROLES_PRUEBA);
    // Sin proceso padre (p. ej. `node dist/api-controlada.js` a mano) no arranca.
    expect(() => {
      exigirControlesDePrueba(local, false);
    }).toThrow(/solo la arranca la e2e/);
  });
});

/** Archivos de src/ que alcanza `entrada` por sus import relativos (lo que Vercel empaqueta). */
function alcanzables(entrada: string): Set<string> {
  const vistos = new Set<string>();
  const pendientes = [resolve(import.meta.dirname, '..', entrada)];
  for (let archivo = pendientes.pop(); archivo !== undefined; archivo = pendientes.pop()) {
    if (vistos.has(archivo)) continue;
    vistos.add(archivo);
    const codigo = readFileSync(archivo, 'utf8');
    for (const [, ruta] of codigo.matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)\.js'/g)) {
      const ts = resolve(dirname(archivo), `${ruta ?? ''}.ts`);
      if (existsSync(ts)) pendientes.push(ts);
    }
  }
  return new Set([...vistos].map((a) => relative(resolve(import.meta.dirname, '..'), a)));
}

describe('T-55 (#374) · la API publicada no lleva los controles de prueba', () => {
  it('main.ts y el consumidor de Vercel Queues (consumidor-colas.ts) no importan controles-prueba ni api-controlada', () => {
    for (const entrada of ['main.ts', 'consumidor-colas.ts']) {
      const archivos = alcanzables(entrada);
      expect(archivos.size, entrada).toBeGreaterThan(50);
      expect(
        [...archivos].filter((a) => a.startsWith('controles-prueba') || a === 'api-controlada.ts'),
        entrada,
      ).toEqual([]);
    }
    // La API controlada sí los usa (la prueba de arriba mira lo que debe mirar).
    expect(alcanzables('api-controlada.ts').has('controles-prueba/reloj-controlable.ts')).toBe(
      true,
    );
  });
});

describe('T-55 (#374) · RelojControlable', () => {
  it('da la hora real hasta que se fija y luego se queda en ese momento', () => {
    const reloj = new RelojControlable();
    expect(Math.abs(reloj.ahora().getTime() - Date.now())).toBeLessThan(1_000);
    reloj.fijar(lima('2026-12-14', '22:30'));
    expect(reloj.ahora()).toEqual(lima('2026-12-14', '22:30'));
    expect(() => {
      reloj.fijar(new Date('no'));
    }).toThrow('El momento del reloj no es válido.');
  });
});

describe('T-55 (#374) · ColasControladas sigue al reloj controlable', () => {
  function cola() {
    const reloj = new RelojControlable();
    reloj.fijar(lima('2026-12-14', '10:00'));
    const colas = new ColasControladas(reloj);
    const entregados: string[] = [];
    colas.registrarProcesador<{ n: string }>('notificaciones-envio', (c) => {
      entregados.push(c.n);
      return Promise.resolve();
    });
    return { reloj, colas, entregados };
  }

  it('RN-NOT-03: un trabajo con retraso sale cuando el reloj llega a su hora, no antes', async () => {
    const { reloj, colas, entregados } = cola();
    await colas.encolar('notificaciones-envio', { n: 'ya' });
    await colas.encolar('notificaciones-envio', { n: 'al-minuto' }, { retrasoSegundos: 60 });
    await colas.esperarVacia();
    expect(entregados).toEqual(['ya']);
    expect(colas.pendientes()).toEqual([
      {
        tema: 'notificaciones-envio',
        carga: { n: 'al-minuto' },
        vence: lima('2026-12-14', '10:01').toISOString(),
      },
    ]);
    reloj.fijar(new Date(lima('2026-12-14', '10:01').getTime() - 1_000));
    await colas.esperarVacia();
    expect(entregados).toEqual(['ya']);
    reloj.fijar(lima('2026-12-14', '10:01'));
    await colas.esperarVacia();
    expect(entregados).toEqual(['ya', 'al-minuto']);
    expect(colas.pendientes()).toEqual([]);
  });

  it('pausada retiene los mensajes en cola hasta reanudar', async () => {
    const { colas, entregados } = cola();
    colas.pausar();
    for (const n of ['1', '2']) await colas.encolar('notificaciones-envio', { n });
    await colas.esperarVacia();
    expect(entregados).toEqual([]);
    expect(colas.pendientes('notificaciones-envio')).toHaveLength(2);
    colas.reanudar();
    await colas.esperarVacia();
    expect(entregados).toEqual(['1', '2']);
  });

  it('respeta la clave de idempotencia, no programa tareas periódicas y anota los errores', async () => {
    const { colas, entregados } = cola();
    await colas.encolar('notificaciones-envio', { n: 'a' }, { claveIdempotencia: 'k' });
    await colas.encolar('notificaciones-envio', { n: 'b' }, { claveIdempotencia: 'k' });
    await colas.encolar('notificaciones-envio', { n: 'c' }, { periodica: true });
    colas.registrarProcesador('otro-tema', () => Promise.reject(new Error('se cayó')));
    await colas.encolar('otro-tema', {});
    await colas.esperarVacia();
    expect(entregados).toEqual(['a']);
    expect(colas.tareasPeriodicasEnPlataforma).toBe(true);
    expect(colas.fallidos).toEqual([{ tema: 'otro-tema', error: 'se cayó' }]);
  });
});

describe('T-55 (#374) · ProveedoresControlables', () => {
  it('RN-NOT-03: el correo y el WhatsApp fallan como el proveedor y anotan cada intento con la hora', async () => {
    const reloj = new RelojControlable();
    reloj.fijar(lima('2026-12-14', '10:00'));
    const p = new ProveedoresControlables(reloj);
    const correo = p.correo({ enviar: () => Promise.resolve({ id: 'c-1' }) });
    const whatsapp = p.whatsapp({
      proveedor: 'local',
      enviarPlantilla: () => Promise.resolve({ id: 'w-1' }),
      consultarNumero: () =>
        Promise.resolve({ verificado: true, numero: null, nombreVisible: null }),
    });
    const mensaje = { para: ['rosa@andina.test'], asunto: 'Hola', texto: 'x', de: 'A <a@b.pe>' };
    await expect(correo.enviar(mensaje)).resolves.toEqual({ id: 'c-1' });

    p.fallar('correo', { mensaje: 'HTTP 503', temporal: true });
    const fallo = correo.enviar(mensaje);
    await expect(fallo).rejects.toBeInstanceOf(ErrorProveedorCorreo);
    await expect(fallo).rejects.toMatchObject({ temporal: true, message: 'HTTP 503' });

    p.fallar('whatsapp', { mensaje: 'Meta no está disponible', temporal: true });
    const wa = { para: '51987654321', plantilla: 'novit_x', idioma: 'es', parametros: [] };
    await expect(
      whatsapp.enviarPlantilla({ numeroId: '1', token: 't' }, wa),
    ).rejects.toBeInstanceOf(ErrorProveedorWhatsapp);
    p.fallar('whatsapp', null);
    await expect(whatsapp.enviarPlantilla({ numeroId: '1', token: 't' }, wa)).resolves.toEqual({
      id: 'w-1',
    });

    const momento = lima('2026-12-14', '10:00').toISOString();
    expect(p.intentos).toEqual([
      { canal: 'correo', para: 'rosa@andina.test', de: 'A <a@b.pe>', asunto: 'Hola', momento },
      {
        canal: 'correo',
        para: 'rosa@andina.test',
        de: 'A <a@b.pe>',
        asunto: 'Hola',
        momento,
        error: 'HTTP 503',
      },
      {
        canal: 'whatsapp',
        para: '51987654321',
        plantilla: 'novit_x',
        momento,
        error: 'Meta no está disponible',
      },
      { canal: 'whatsapp', para: '51987654321', plantilla: 'novit_x', momento },
    ]);
  });
});
