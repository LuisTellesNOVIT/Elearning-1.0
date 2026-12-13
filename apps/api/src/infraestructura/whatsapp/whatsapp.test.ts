import { readdirSync, writeFileSync } from 'node:fs';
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
    const interno: ServicioWhatsapp = {
      proveedor: 'Meta',
      enviarPlantilla: vi.fn(() => Promise.resolve({ id: 'wamid.1' })),
      consultarNumero: vi.fn(),
    };
    await new WhatsappDestinoPruebas(interno, '912345678').enviarPlantilla(credenciales, mensaje);
    expect(interno.enviarPlantilla).toHaveBeenCalledWith(credenciales, {
      ...mensaje,
      para: '51912345678',
    });
    const sinNumero = new WhatsappDestinoPruebas(interno, undefined);
    await expect(sinNumero.enviarPlantilla(credenciales, mensaje)).rejects.toMatchObject({
      temporal: false,
    });
    expect(interno.enviarPlantilla).toHaveBeenCalledTimes(1);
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
});
