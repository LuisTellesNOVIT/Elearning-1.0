/**
 * Pasos de organizacion-y-empresas.feature: CP-ORG-03 (RN-ORG-03; #143, hallazgo A3).
 *
 * En la etapa 0 la empresa se suspende y se reactiva con datos de prueba: la pantalla para hacerlo
 * es de HU-S01 (etapa 4, CP-ORG-11), como dice la nota del caso. El escenario crea su propia
 * «Empresa Andina S.A.C.» con un trabajador de DNI 45392423 (el dato del caso) y una clave propia;
 * se turna con CP-SEG-01 y CP-SEG-19, que usan el mismo DNI.
 *
 * «Envío de mensajes»: en la etapa 0 los únicos mensajes a los usuarios de una empresa son el
 * enlace de recuperación, el código 2FA y la invitación (decisión #3, solo correo). El paso pide
 * los dos primeros para el trabajador y la admin de la empresa suspendida; ninguno debe salir.
 */
import { expect, type Page } from '@playwright/test';
import {
  api,
  bd,
  codigoTotp,
  correosDe,
  crearCuenta,
  crearEmpresa,
  type Cuenta,
  digitos,
  DNI_NORMA,
  type RespuestaApi,
} from '../datos-acceso.js';
import { Cuando, Dado, Entonces } from './bdd.js';

const SUSPENDIDA = 'Tu empresa no tiene acceso activo. Contacta a tu administrador.';

/** Paso con el texto exacto del .feature (el texto trae «.», «=» y «»»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Ingreso {
  estado: number;
  cuerpo: Record<string, unknown>;
  alerta: string | null;
  url: string;
}

interface Estado {
  empresa: string;
  trabajador: Cuenta;
  admin: Cuenta;
  datos_antes: Record<string, unknown>;
  ingreso_suspendida: Ingreso;
  ingreso_reactivada: Ingreso;
  superadmin: RespuestaApi;
  mensajes: { estados: number[]; correos: number };
}

type Contexto = Map<string, unknown>;
function leer<K extends keyof Estado>(contexto: Contexto, clave: K): Estado[K] {
  if (!contexto.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return contexto.get(clave) as Estado[K];
}

/** Datos del trabajador que la suspensión no debe tocar. */
async function datosDe(usuarioId: string): Promise<Record<string, unknown>> {
  const u = await bd().usuario.findUniqueOrThrow({
    where: { id: usuarioId },
    include: { roles: { include: { rol: { select: { clave: true } } } } },
  });
  return {
    empresa_id: u.empresa_id,
    nro_documento: u.nro_documento,
    nombres: u.nombres,
    apellido_paterno: u.apellido_paterno,
    email: u.email,
    password_hash: u.password_hash,
    eliminado_en: u.eliminado_en,
    roles: u.roles.map((r) => r.rol.clave),
  };
}

/** Ingresa por la pantalla de login con DNI y clave; devuelve lo que respondió y mostró. */
async function ingresarPorPantalla(page: Page, cuenta: Cuenta): Promise<Ingreso> {
  await page.goto('/ingresar');
  await page.getByLabel('Correo o DNI').fill(cuenta.dni);
  await page.getByLabel('Contraseña o PIN').fill(cuenta.password);
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/v1/auth/login'));
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const r = await respuesta;
  const cuerpo = (await r.json()) as Record<string, unknown>;
  let alerta: string | null = null;
  if (!r.ok()) {
    const caja = page.locator('.fs-alerta[role="alert"]');
    await expect(caja).toBeVisible();
    alerta = (await caja.textContent())?.trim() ?? null;
  } else {
    await expect(page).toHaveURL(/\/inicio$/);
  }
  return { estado: r.status(), cuerpo, alerta, url: page.url() };
}

Dado(
  exacto('Empresa Andina con empresa.estado = suspendida y un trabajador activo'),
  async ({ contexto, bloquear }) => {
    // CP-SEG-01 y CP-SEG-19 usan el mismo DNI: los casos se turnan.
    await bloquear(`dni-${DNI_NORMA}`);
    const empresa = await crearEmpresa('Empresa Andina S.A.C.');
    const trabajador = await crearCuenta('trabajador', {
      empresa_id: empresa,
      dni: DNI_NORMA,
      // Clave propia: solo esta cuenta coincide, aunque la semilla tenga otra Norma Quispe.
      password: `Andina${digitos(6)}`,
      nombres: 'Norma',
      apellido: 'Quispe',
    });
    const admin = await crearCuenta('admin_empresa', {
      empresa_id: empresa,
      nombres: 'María',
      apellido: 'Fuentes',
    });
    await bd().empresa.update({ where: { id: empresa }, data: { estado: 'suspendida' } });
    contexto.set('empresa', empresa);
    contexto.set('trabajador', trabajador);
    contexto.set('admin', admin);
    contexto.set('datos_antes', await datosDe(trabajador.id));
  },
);

Cuando(
  exacto('El trabajador ingresa con sus credenciales correctas'),
  async ({ page, contexto }) => {
    contexto.set(
      'ingreso_suspendida',
      await ingresarPorPantalla(page, leer(contexto, 'trabajador')),
    );
  },
);

Cuando(exacto('Un superadmin ingresa con sus credenciales y su 2FA'), async ({ contexto }) => {
  const sa = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: sa.email, clave: sa.password },
  });
  expect(login.estado).toBe(200);
  expect(login.cuerpo).toMatchObject({ requiere_2fa: true, canal: 'app' });
  // Primer ingreso: registra la app autenticadora con el QR y escribe su código (decisión #7).
  const registro = login.cuerpo.registro_app as { secreto: string };
  contexto.set(
    'superadmin',
    await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(registro.secreto) },
    }),
  );
});

Cuando(
  exacto('Se ejecuta un envío de mensajes para usuarios de Empresa Andina'),
  async ({ contexto }) => {
    const trabajador = leer(contexto, 'trabajador');
    const admin = leer(contexto, 'admin');
    const recuperar = async (correo: string) =>
      (await api('POST', '/auth/recuperar', { cuerpo: { correo } })).estado;
    const estados = [
      // Enlace de recuperación (RN-SEG-14): responde 202 igual, pero no debe salir.
      await recuperar(trabajador.email),
      await recuperar(admin.email),
      // Código 2FA de la admin (RN-SEG-04): su login responde 403 antes de emitirlo.
      (
        await api('POST', '/auth/login', {
          cuerpo: { identificador: admin.email, clave: admin.password },
        })
      ).estado,
    ];
    // El correo de recuperación se encola (#143, B6): se da tiempo a que salga, si saliera.
    await new Promise((r) => setTimeout(r, 1_500));
    const correos =
      (await correosDe(trabajador.email)).length + (await correosDe(admin.email)).length;
    contexto.set('mensajes', { estados, correos });
  },
);

Cuando(
  exacto('Se reactiva la empresa y el trabajador vuelve a ingresar'),
  async ({ page, contexto }) => {
    await bd().empresa.update({
      where: { id: leer(contexto, 'empresa') },
      data: { estado: 'activa' },
    });
    contexto.set(
      'ingreso_reactivada',
      await ingresarPorPantalla(page, leer(contexto, 'trabajador')),
    );
  },
);

Entonces(exacto(`El trabajador recibe 403 «${SUSPENDIDA}»`), ({ contexto }) => {
  const ingreso = leer(contexto, 'ingreso_suspendida');
  expect(ingreso.estado).toBe(403);
  expect(ingreso.cuerpo).toEqual({ error: { codigo: 'SIN_PERMISO', mensaje: SUSPENDIDA } });
  expect(ingreso.alerta).toBe(SUSPENDIDA);
});

Entonces(exacto('El superadmin ingresa'), ({ contexto }) => {
  const r = leer(contexto, 'superadmin');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  expect(r.cuerpo).toMatchObject({ portal: 'consola', token_type: 'Bearer' });
});

Entonces(exacto('No sale ningún mensaje a los usuarios de la empresa'), ({ contexto }) => {
  const { estados, correos } = leer(contexto, 'mensajes');
  expect(estados).toEqual([202, 202, 403]);
  expect(correos).toBe(0);
});

Entonces(
  exacto('Al reactivarla, el trabajador ingresa y sus datos siguen completos'),
  async ({ contexto }) => {
    const ingreso = leer(contexto, 'ingreso_reactivada');
    expect(ingreso.estado).toBe(200);
    expect(ingreso.url).toMatch(/\/inicio$/);
    expect(ingreso.cuerpo).toMatchObject({ portal: 'trabajador' });
    const trabajador = leer(contexto, 'trabajador');
    expect(await datosDe(trabajador.id)).toEqual(leer(contexto, 'datos_antes'));
    // Deja el DNI de la semilla como estaba para CP-SEG-01 y CP-SEG-19.
    await bd().usuario.update({
      where: { id: trabajador.id },
      data: { eliminado_en: new Date(), estado: 'inactivo' },
    });
  },
);
