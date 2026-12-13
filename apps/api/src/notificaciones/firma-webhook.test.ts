import { describe, expect, it } from 'vitest';
import { firmaValida, firmarAviso } from './firma-webhook.js';

const SECRETO = `whsec_${Buffer.from('secreto-del-webhook-de-pruebas-32b').toString('base64')}`;
const ahora = new Date('2026-12-14T15:00:00Z');
const sello = String(Math.floor(ahora.getTime() / 1000));
const cuerpo = '{"type":"email.bounced","data":{"email_id":"re_1"}}';

describe('Firma de los avisos del proveedor de correo (P-106 #204, punto 5)', () => {
  it('acepta la firma del proveedor y la de un secreto rotado en la misma cabecera', () => {
    const firma = firmarAviso(SECRETO, 'msg_1', sello, cuerpo);
    const cabeceras = { id: 'msg_1', sello, firma };
    expect(firmaValida(SECRETO, cabeceras, Buffer.from(cuerpo), ahora)).toBe(true);
    const otra = firmarAviso(
      `whsec_${Buffer.from('otro').toString('base64')}`,
      'msg_1',
      sello,
      cuerpo,
    );
    expect(
      firmaValida(SECRETO, { ...cabeceras, firma: `${otra} ${firma}` }, Buffer.from(cuerpo), ahora),
    ).toBe(true);
  });

  it('rechaza un cuerpo cambiado, otro id, otro secreto, sin cabeceras o fuera de los 5 minutos', () => {
    const firma = firmarAviso(SECRETO, 'msg_1', sello, cuerpo);
    const ok = { id: 'msg_1', sello, firma };
    const b = Buffer.from(cuerpo);
    expect(firmaValida(SECRETO, ok, Buffer.from(cuerpo.replace('re_1', 're_2')), ahora)).toBe(
      false,
    );
    expect(firmaValida(SECRETO, { ...ok, id: 'msg_2' }, b, ahora)).toBe(false);
    expect(firmaValida(`whsec_${Buffer.from('x').toString('base64')}`, ok, b, ahora)).toBe(false);
    expect(firmaValida(SECRETO, { ...ok, firma: undefined }, b, ahora)).toBe(false);
    expect(firmaValida(SECRETO, { ...ok, firma: 'v1,' }, b, ahora)).toBe(false);
    expect(firmaValida(SECRETO, { ...ok, firma: firma.replace('v1', 'v2') }, b, ahora)).toBe(false);
    const tarde = new Date(ahora.getTime() + 301_000);
    expect(firmaValida(SECRETO, ok, b, tarde)).toBe(false);
    expect(firmaValida(SECRETO, { ...ok, sello: 'abc' }, b, ahora)).toBe(false);
  });
});
