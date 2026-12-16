/**
 * T-59 (#378) · CP-ORG-20 de organizacion-y-empresas.feature: reenviar la invitación al admin de
 * empresa que quedó activo con PIN y sin contraseña porque se autoactivó con el QR antes de aceptar
 * el enlace de «Nombrar admin» (P-168 #368, aprobada por NOVIT el 16/12/2026; P-163 #344, punto 7).
 *
 * El escenario crea su propia aseguradora con `crearAndina` y su admin de aseguradora: la base de
 * la e2e es compartida y el alcance del AA es su aseguradora (RN-ORG-02).
 */
import { randomInt, randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { expect } from '@playwright/test';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  type CuentaAseguradora,
} from '../datos-aseguradora.js';
import { api, correosDe, type RespuestaApi, tokenSuperadmin } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, dniAleatorio } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const MENSAJE_SOLO_INVITADOS = 'Solo se reenvía la invitación a un usuario invitado.';

interface Persona {
  id: string;
  dni: string;
  email: string;
  pin: string;
  nombre: string;
}

interface Estado {
  empresa?: string;
  aa?: CuentaAseguradora;
  juan?: Persona;
  rosa?: Persona;
  enlaceAnterior?: string;
  botones?: { reenviar: boolean; copiar: boolean };
  reenvio?: { estado: number; aviso: boolean };
  activado?: RespuestaApi;
  aRosa?: RespuestaApi;
}

const estado = (mundo: Mundo) => mundo as unknown as Estado;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

/** Tokens del enlace /activar/{token} que llegaron por correo a `email`, del más viejo al nuevo. */
async function enlacesDe(email: string): Promise<string[]> {
  return (await correosDe(email))
    .map((m) => /\/activar\/([\w-]+)/.exec(m.texto)?.[1])
    .filter((t): t is string => t !== undefined);
}

/** Cuenta activa con PIN, como la deja la autoactivación por DNI (RN-ACT-08). */
async function activaConPin(empresa: string, nombre: string, roles: string[]): Promise<Persona> {
  const dni = dniAleatorio();
  const email = correoUnico(nombre.toLowerCase());
  const pin = String(randomInt(100_000, 999_999));
  const u = await bd().usuario.create({
    data: {
      empresa_id: empresa,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: nombre,
      apellido_paterno: 'Quispe',
      apellido_materno: 'Huamán',
      email,
      correo_verificado_en: new Date(),
      pin_hash: await hash(pin),
      password_hash: null,
      debe_cambiar_password: false,
      estado: 'activo',
      origen: 'emifast',
    },
  });
  for (const clave of roles) {
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave } });
    await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
  }
  return { id: u.id, dni, email, pin, nombre: `${nombre} Quispe Huamán` };
}

Dado(
  'una empresa de FeSeguros cuyo admin, Juan, se autoactivó con el QR antes de aceptar la invitación y quedó activo con PIN, y Rosa, trabajadora activa con PIN',
  async ({ mundo }) => {
    const e = estado(mundo);
    const andina = await crearAndina();
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: andina.empresa },
      select: { aseguradora_id: true },
    });
    e.empresa = andina.empresa;
    e.aa = await adminDeAseguradora(aseguradora_id, 'Lucía');
    e.juan = await activaConPin(andina.empresa, 'Juan', ['trabajador', 'admin_empresa']);
    e.rosa = await activaConPin(andina.empresa, 'Rosa', ['trabajador']);
    // El enlace de «Nombrar admin» quedó anulado al autoactivarse con el QR (RN-SEG-13).
    const ahora = new Date();
    const anterior = await bd().tokenAcceso.create({
      data: {
        usuario_id: e.juan.id,
        empresa_id: andina.empresa,
        tipo: 'invitacion',
        token_hash: randomUUID(),
        expira_en: new Date(ahora.getTime() + 7 * 86_400_000),
        anulado_en: ahora,
      },
    });
    e.enlaceAnterior = anterior.id;
  },
);

Cuando(
  'Un admin de FeSeguros abre el detalle de la empresa en Clientes y usa «Reenviar invitación» para Juan',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const juan = exigir(e.juan, 'Juan');
    await aseguradoraEnNavegador(page, exigir(e.aa, 'el AA'));
    const empresa = exigir(e.empresa, 'la empresa');
    const [detalle] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith(`/v1/empresas/${empresa}`) && r.request().method() === 'GET',
      ),
      page.goto(`/consola/clientes/${empresa}`),
    ]);
    expect(detalle.status()).toBe(200);
    const reenviar = page.getByRole('button', { name: `Reenviar invitación a ${juan.nombre}` });
    const copiar = page.getByRole('button', { name: `Copiar enlace de ${juan.nombre}` });
    await expect(reenviar).toBeVisible();
    e.botones = { reenviar: await reenviar.isVisible(), copiar: await copiar.isVisible() };
    const [r] = await Promise.all([
      page.waitForResponse(
        (x) =>
          x.url().endsWith(`/v1/usuarios/${juan.id}/reenviar-invitacion`) &&
          x.request().method() === 'POST',
      ),
      reenviar.click(),
    ]);
    const aviso = page.getByText(`Reenviamos la invitación a ${juan.nombre}.`);
    await expect(aviso).toBeVisible();
    e.reenvio = { estado: r.status(), aviso: await aviso.isVisible() };
  },
);

Cuando('Juan acepta el enlace nuevo y define su contraseña', async ({ mundo }) => {
  const e = estado(mundo);
  const juan = exigir(e.juan, 'Juan');
  let token: string | undefined;
  await expect
    .poll(async () => {
      token = (await enlacesDe(juan.email)).at(-1);
      return token !== undefined;
    })
    .toBe(true);
  e.activado = await api('POST', '/auth/activar', {
    cuerpo: { token: exigir(token, 'el enlace'), password: CLAVE_E2E },
  });
});

Cuando('El superadmin intenta reenviar la invitación a Rosa', async ({ mundo }) => {
  const e = estado(mundo);
  e.aRosa = await api('POST', `/usuarios/${exigir(e.rosa, 'Rosa').id}/reenviar-invitacion`, {
    token: await tokenSuperadmin(),
    cuerpo: { canal: 'copiar' },
  });
});

Entonces('El detalle muestra «Reenviar invitación» y «Copiar enlace» para Juan', ({ mundo }) => {
  expect(estado(mundo).botones).toEqual({ reenviar: true, copiar: true });
});

Entonces(
  'Juan recibe por correo un enlace nuevo de 7 días y el anterior queda anulado',
  async ({ mundo }) => {
    const e = estado(mundo);
    const juan = exigir(e.juan, 'Juan');
    expect(e.reenvio).toEqual({ estado: 200, aviso: true });
    expect(await enlacesDe(juan.email)).toHaveLength(1);
    const tokens = await bd().tokenAcceso.findMany({
      where: { usuario_id: juan.id, tipo: 'invitacion' },
      orderBy: { creado_en: 'asc' },
    });
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.id).toBe(e.enlaceAnterior);
    expect(tokens[0]?.anulado_en).not.toBeNull();
    const nuevo = exigir(tokens[1], 'el enlace nuevo');
    expect(nuevo.emitido_por).toBe(e.aa?.id);
    const dias = (nuevo.expira_en.getTime() - nuevo.creado_en.getTime()) / 86_400_000;
    expect(Math.round(dias)).toBe(7);
  },
);

Entonces('Juan sigue activo, ingresa con su contraseña y ya no con su PIN', async ({ mundo }) => {
  const e = estado(mundo);
  const juan = exigir(e.juan, 'Juan');
  const activado = exigir(e.activado, 'la activación');
  expect(activado.estado, JSON.stringify(activado.cuerpo)).toBe(200);
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: juan.id } });
  expect(u).toMatchObject({ estado: 'activo', pin_hash: null });
  expect(u.password_hash).not.toBeNull();
  const conPin = await api('POST', '/auth/login', {
    cuerpo: { identificador: juan.dni, clave: juan.pin },
  });
  expect(conPin.estado).toBe(401);
  const conClave = await api('POST', '/auth/login', {
    cuerpo: { identificador: juan.dni, clave: CLAVE_E2E },
  });
  expect(conClave.estado, JSON.stringify(conClave.cuerpo)).toBe(200);
});

Entonces(
  `El reenvío a Rosa responde 409 CONFLICTO «${MENSAJE_SOLO_INVITADOS}»`,
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = exigir(e.aRosa, 'el reenvío a Rosa');
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toEqual({ codigo: 'CONFLICTO', mensaje: MENSAJE_SOLO_INVITADOS });
    expect(
      await bd().tokenAcceso.count({
        where: { usuario_id: exigir(e.rosa, 'Rosa').id, tipo: 'invitacion' },
      }),
    ).toBe(0);
  },
);

Entonces('El reenvío queda en registro_auditoria con quién lo hizo', async ({ mundo }) => {
  const e = estado(mundo);
  const auditoria = await bd().registroAuditoria.findFirstOrThrow({
    where: { accion: 'usuario.reenviar_invitacion', entidad_id: e.juan?.id },
  });
  expect(auditoria).toMatchObject({ usuario_id: e.aa?.id, empresa_id: e.empresa });
});
