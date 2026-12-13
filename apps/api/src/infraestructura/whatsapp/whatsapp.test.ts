import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configuracionDePrueba, directorioTemporal } from '../../../test/utilidades.js';
import { VerificadorDnsLocal } from '../dns/verificador-dns.js';
import { crearServicioWhatsapp, crearVerificadorDns } from '../fabricas.js';
import {
  ErrorProveedorWhatsapp,
  type MensajePlantillaWhatsapp,
  type ServicioWhatsapp,
} from './servicio-whatsapp.js';
import { WhatsappDestinoPruebas } from './whatsapp-destino-pruebas.js';
import { WhatsappLocal } from './whatsapp-local.js';
import { WhatsappMeta } from './whatsapp-meta.js';

// HU-S04 (#75): WhatsApp detrás de una interfaz propia (Meta en Vercel, simulado en local) y
// SPF/DKIM/DMARC del correo (RN-INT-05).

const mensaje: MensajePlantillaWhatsapp = {
  para: '51987654321',
  plantilla: 'novit_certificado_por_vencer',
  idioma: 'es',
  parametros: ['Norma', 'SST'],
};
const credenciales = { numeroId: '1234567890', token: 'EAAprueba12345' };

describe('WhatsApp e infraestructura de integraciones', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('RN-INT-06: WhatsappLocal guarda el mensaje en disco y no usa la red', async () => {
    const red = vi.spyOn(globalThis, 'fetch');
    const directorio = directorioTemporal('whatsapp');
    const { id } = await new WhatsappLocal(directorio).enviarPlantilla(credenciales, mensaje);
    expect(red).not.toHaveBeenCalled();
    expect(readdirSync(directorio)).toEqual([`${id}.json`]);
  });

  it('RN-INT-03: WhatsappLocal rechaza un token inválido y marca sin verificar el número que empieza en 0', async () => {
    const local = new WhatsappLocal(directorioTemporal('whatsapp'));
    await expect(local.consultarNumero({ ...credenciales, token: 'otro' })).rejects.toBeInstanceOf(
      ErrorProveedorWhatsapp,
    );
    expect((await local.consultarNumero(credenciales)).verificado).toBe(true);
    expect((await local.consultarNumero({ ...credenciales, numeroId: '0123456' })).verificado).toBe(
      false,
    );
  });

  it('RN-NOT-04: no envía a un destino fuera de Perú ni con un nombre de plantilla inválido', async () => {
    const local = new WhatsappLocal(directorioTemporal('whatsapp'));
    await expect(
      local.enviarPlantilla(credenciales, { ...mensaje, para: '1555000111' }),
    ).rejects.toThrow('Destino de WhatsApp inválido.');
    await expect(
      local.enviarPlantilla(credenciales, { ...mensaje, plantilla: 'Aviso libre' }),
    ).rejects.toThrow('Nombre de plantilla de WhatsApp inválido.');
  });

  it('fuera de producción todo WhatsApp va al celular de pruebas; sin él no sale ninguno', async () => {
    const enviar = vi.fn(() => Promise.resolve({ id: 'wamid.1' }));
    const interno: ServicioWhatsapp = {
      proveedor: 'Meta',
      enviarPlantilla: enviar,
      consultarNumero: vi.fn(),
    };
    await new WhatsappDestinoPruebas(interno, '912345678').enviarPlantilla(credenciales, mensaje);
    expect(enviar).toHaveBeenCalledWith(credenciales, {
      ...mensaje,
      para: '51912345678',
    });
    const sinNumero = new WhatsappDestinoPruebas(interno, undefined);
    await expect(sinNumero.enviarPlantilla(credenciales, mensaje)).rejects.toMatchObject({
      temporal: false,
    });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('la fábrica elige el simulado en local y Meta con destino de pruebas fuera de producción', () => {
    expect(crearServicioWhatsapp(configuracionDePrueba())).toBeInstanceOf(WhatsappLocal);
    const vista = crearServicioWhatsapp(
      configuracionDePrueba({ WHATSAPP_DRIVER: 'meta', WHATSAPP_PRUEBAS: '912345678' }),
    );
    expect(vista).toBeInstanceOf(WhatsappDestinoPruebas);
    expect(vista).not.toBeInstanceOf(WhatsappMeta);
  });

  it('RN-INT-05: el verificador local lee el archivo; sin el dominio, pasa', async () => {
    const archivo = join(directorioTemporal('dns'), 'dns.json');
    writeFileSync(archivo, JSON.stringify({ 'novitlearning.pe': { dmarc: false } }));
    const dns = new VerificadorDnsLocal(archivo);
    expect(await dns.verificar('novitlearning.pe')).toEqual({
      dominio: 'novitlearning.pe',
      spf: true,
      dkim: true,
      dmarc: false,
    });
    expect((await dns.verificar('otro.pe')).dmarc).toBe(true);
    expect(crearVerificadorDns(configuracionDePrueba())).toBeInstanceOf(VerificadorDnsLocal);
  });

  it('RN-REP-02 (T-28 #243): con documento, Meta recibe primero el archivo y la plantilla lo lleva en la cabecera', async () => {
    const llamadas: { url: string; init: RequestInit }[] = [];
    const fetchFalso = vi.fn((url: string, init: RequestInit) => {
      llamadas.push({ url, init });
      const cuerpo = url.endsWith('/media') ? { id: 'media-1' } : { messages: [{ id: 'wamid.9' }] };
      return Promise.resolve(new Response(JSON.stringify(cuerpo), { status: 200 }));
    });
    const meta = new WhatsappMeta(fetchFalso as unknown as typeof fetch, 'https://meta.prueba');
    const documento = {
      nombre: 'reporte-avance.pdf',
      contenido: Buffer.from('%PDF-1.7 prueba'),
      tipoContenido: 'application/pdf',
    };
    const r = await meta.enviarPlantilla(credenciales, {
      ...mensaje,
      plantilla: 'novit_reporte_programado',
      documento,
    });
    expect(r.id).toBe('wamid.9');
    expect(llamadas.map((l) => l.url)).toEqual([
      'https://meta.prueba/v23.0/1234567890/media',
      'https://meta.prueba/v23.0/1234567890/messages',
    ]);
    const subida = llamadas[0]?.init.body as FormData;
    expect(subida).toBeInstanceOf(FormData);
    expect(subida.get('messaging_product')).toBe('whatsapp');
    expect(subida.get('type')).toBe('application/pdf');
    expect((subida.get('file') as File).name).toBe('reporte-avance.pdf');
    // Sin Content-Type fijo: fetch pone el multipart con su separador.
    expect((llamadas[0]?.init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    const plantilla = JSON.parse(llamadas[1]?.init.body as string) as {
      template: { components: unknown[] };
    };
    expect(plantilla.template.components).toEqual([
      {
        type: 'header',
        parameters: [
          { type: 'document', document: { id: 'media-1', filename: 'reporte-avance.pdf' } },
        ],
      },
      {
        type: 'body',
        parameters: [
          { type: 'text', text: 'Norma' },
          { type: 'text', text: 'SST' },
        ],
      },
    ]);
  });

  it('RN-REP-02: WhatsappLocal guarda el nombre, tipo y tamaño del documento, no su contenido', async () => {
    const directorio = directorioTemporal('whatsapp');
    const { id } = await new WhatsappLocal(directorio).enviarPlantilla(credenciales, {
      ...mensaje,
      documento: {
        nombre: 'reporte.xlsx',
        contenido: Buffer.from('contenido-del-excel'),
        tipoContenido: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });
    const guardado = JSON.parse(readFileSync(join(directorio, `${id}.json`), 'utf8')) as {
      documento: unknown;
    };
    expect(guardado.documento).toEqual({
      nombre: 'reporte.xlsx',
      tipoContenido: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes: 19,
    });
    await expect(
      new WhatsappLocal(directorio).enviarPlantilla(credenciales, {
        ...mensaje,
        documento: {
          nombre: 'a/b.pdf',
          contenido: Buffer.from('x'),
          tipoContenido: 'application/pdf',
        },
      }),
    ).rejects.toThrow('Nombre de documento de WhatsApp inválido.');
  });
});
