import { readFile } from 'node:fs/promises';
import { resolveTxt } from 'node:dns/promises';
import { resolve } from 'node:path';

/**
 * Verificación de SPF, DKIM y DMARC del dominio remitente (RN-INT-05, CP-INT-06) detrás de una
 * interfaz: el DNS real en los ambientes de Vercel y AWS, y registros de un archivo en local.
 */
export interface ResultadoDns {
  dominio: string;
  spf: boolean;
  dkim: boolean;
  dmarc: boolean;
}

export interface VerificadorDns {
  verificar(dominio: string, selectorDkim: string): Promise<ResultadoDns>;
}

export const VERIFICADOR_DNS = Symbol('VERIFICADOR_DNS');

type ResolverTxt = (nombre: string) => Promise<string[][]>;

/** Registros TXT unidos (un registro largo llega partido en trozos). Sin registro, lista vacía. */
async function txt(resolver: ResolverTxt, nombre: string): Promise<string[]> {
  try {
    return (await resolver(nombre)).map((partes) => partes.join(''));
  } catch {
    return [];
  }
}

/**
 * DNS real: SPF en el TXT del dominio («v=spf1»), DKIM en «{selector}._domainkey.{dominio}»
 * (Resend usa el selector «resend»; SES, los suyos) y DMARC en «_dmarc.{dominio}» («v=DMARC1»).
 */
export class VerificadorDnsReal implements VerificadorDns {
  constructor(private readonly resolver: ResolverTxt = resolveTxt) {}

  async verificar(dominio: string, selectorDkim: string): Promise<ResultadoDns> {
    const [raiz, dkim, dmarc] = await Promise.all([
      txt(this.resolver, dominio),
      txt(this.resolver, `${selectorDkim}._domainkey.${dominio}`),
      txt(this.resolver, `_dmarc.${dominio}`),
    ]);
    return {
      dominio,
      spf: raiz.some((r) => /^v=spf1(\s|$)/i.test(r.trim())),
      dkim: dkim.some((r) => /(^|;)\s*p=[A-Za-z0-9+/=]{16,}/.test(r)),
      dmarc: dmarc.some((r) => /^v=DMARC1\s*;/i.test(r.trim())),
    };
  }
}

/**
 * DNS local (desarrollo, CI y e2e): lee los registros de un archivo JSON
 * `{ "<dominio>": { "spf": true, "dkim": true, "dmarc": false } }`. Un dominio que no está en el
 * archivo (o sin archivo) pasa las tres verificaciones. Así se simula «publicar DMARC» (CP-INT-06).
 */
export class VerificadorDnsLocal implements VerificadorDns {
  private readonly archivo: string;

  constructor(archivo: string) {
    this.archivo = resolve(archivo);
  }

  async verificar(dominio: string): Promise<ResultadoDns> {
    let registros: Record<string, Partial<Omit<ResultadoDns, 'dominio'>>> = {};
    try {
      registros = JSON.parse(await readFile(this.archivo, 'utf8')) as typeof registros;
    } catch {
      registros = {};
    }
    const r = registros[dominio] ?? {};
    return { dominio, spf: r.spf !== false, dkim: r.dkim !== false, dmarc: r.dmarc !== false };
  }
}
