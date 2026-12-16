/**
 * Pasos de la auditoría de acciones sensibles (acceso-y-seguridad.feature), T-54 (#373):
 * - CP-SEG-16 (RN-SEG-12): el admin de empresa y el superadmin hacen las 6 acciones del escenario
 *   por la API con su login real, y el paso lee registro_auditoria.
 * - CP-SEG-17 (RN-SEG-12, plazo de 2 años de #102): un registro de hace 23 meses no se modifica ni
 *   se borra con el rol de la aplicación (novit_app), y la depuración diaria (dist/tarea-depuracion.js)
 *   lo conserva.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect } from '@playwright/test';
import { CONTEXTO_SISTEMA, ejecutarConAlcance } from '@novit/db';
import {
  api,
  codigoTotp,
  crearCuenta,
  type RespuestaApi,
  tokenDe,
  URL_API,
} from '../datos-acceso.js';
import { entornoTareas } from '../datos-certificados.js';
import {
  type Andina,
  bd,
  correoUnico,
  crearAndina,
  crearUsuario,
  dniAleatorio,
  plantillaConFilas,
} from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const TAREA_DEPURACION = resolve(import.meta.dirname, '../../../apps/api/dist/tarea-depuracion.js');

/** La e2e llama a la API en localhost: la IP que queda en la auditoría es la de loopback. */
const IP_LOCAL = /^(127\.0\.0\.1|::1)$/;

/** Lo que guarda cada escenario en el `mundo`. */
interface Estado {
  seg16: Seg16;
  seg17: Seg17;
}

function leer<K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] {
  if (!(clave in mundo)) throw new Error(`El escenario no definió «${clave}».`);
  return mundo[clave] as Estado[K];
}

function exigirEstado(r: RespuestaApi, estado: number): void {
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(estado);
}

// ── CP-SEG-16 · Auditoría de acciones sensibles (RN-SEG-12) ──────────────────────────────────────

interface Seg16 {
  andina: Andina;
  trabajador: string;
  sedeVacia: string;
  superadmin: { id: string; token: string };
  desde: Date;
  remitenteAntes: unknown;
  remitenteNuevo: string;
}

/** Superadmin nuevo con la app autenticadora registrada en su primer ingreso (decisión #7). */
async function superadminConSesion(): Promise<{ id: string; token: string }> {
  const sa = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: sa.email, clave: sa.password },
  });
  exigirEstado(login, 200);
  const registro = login.cuerpo.registro_app as { secreto: string };
  const verificado = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(registro.secreto) },
  });
  exigirEstado(verificado, 200);
  return { id: sa.id, token: String(verificado.cuerpo.access_token) };
}

Dado(
  exacto('un admin de empresa y un superadmin con sesión iniciada'),
  async ({ mundo, integraciones }) => {
    // El superadmin cambia una integración: las filas son únicas y el fixture las deja como estaban.
    expect(integraciones).toBe('bloqueadas');
    const desde = new Date(Date.now() - 1000);
    const andina = await crearAndina();
    // María está en Planta Lima: «Almacén Ate» es una sede sin trabajadores.
    const sedeVacia = (
      await bd().sede.create({ data: { empresa_id: andina.empresa, nombre: 'Almacén Ate' } })
    ).id;
    const trabajador = await crearUsuario(andina.empresa, {
      nombres: 'Rosa',
      paterno: 'Mamani',
      sede: andina.sedes.lima,
      puesto: andina.puestos.soldador,
      // RN-USR-03: el rol supervisor pide correo verificado.
      email: correoUnico('rosa.mamani'),
      verificado: true,
    });
    const superadmin = await superadminConSesion();
    const correo = await bd().integracion.findFirstOrThrow({
      where: { tipo: 'correo', aseguradora_id: null },
      select: { config: true },
    });
    const config = (correo.config ?? {}) as Record<string, unknown>;
    const seg16: Seg16 = {
      andina,
      trabajador,
      sedeVacia,
      superadmin,
      desde,
      remitenteAntes: config.remitente_administrador ?? null,
      remitenteNuevo: `avisos.${randomUUID().slice(0, 8)}@novitlearning.pe`,
    };
    mundo.seg16 = seg16;
  },
);

/** Sube la plantilla con una fila por la API y espera a que la cola la procese. */
async function importarUnaFila(token: string, sede: string, puesto: string): Promise<string> {
  const archivo = await plantillaConFilas([
    ['DNI', dniAleatorio(), 'Luis', 'Ccori', 'Paucar', '987654321', '', sede, '', puesto, 'No'],
  ]);
  const formulario = new FormData();
  formulario.append(
    'archivo',
    new Blob([new Uint8Array(archivo)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'usuarios.xlsx',
  );
  const r = await fetch(`${URL_API}/v1/usuarios/importaciones`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: formulario,
  });
  const cuerpo = (await r.json()) as { id: string };
  expect(r.status, JSON.stringify(cuerpo)).toBe(202);
  await expect
    .poll(
      async () => {
        const estado = await api('GET', `/usuarios/importaciones/${cuerpo.id}`, { token });
        return estado.cuerpo.estado;
      },
      { timeout: 60_000 },
    )
    .not.toBe('validando');
  return cuerpo.id;
}

Cuando(
  exacto(
    'El admin inicia sesión, cambia el rol de un usuario, importa usuarios, exporta calificaciones y elimina una sede sin trabajadores',
  ),
  async ({ mundo }) => {
    const e = leer(mundo, 'seg16');
    // Inicia sesión con el login real: correo, clave y código 2FA del correo (#139).
    const token = await tokenDe(e.andina.maria);
    exigirEstado(
      await api('PATCH', `/usuarios/${e.trabajador}`, {
        token,
        cuerpo: {
          roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede_id: e.andina.sedes.lima }],
        },
      }),
      200,
    );
    await importarUnaFila(token, 'Planta Lima', 'Soldador');
    exigirEstado(
      await api('POST', '/calificaciones/exportaciones', {
        token,
        cuerpo: { tipo: 'calificaciones_xlsx' },
        cabeceras: { 'Idempotency-Key': randomUUID() },
      }),
      202,
    );
    exigirEstado(await api('DELETE', `/sedes/${e.sedeVacia}`, { token }), 204);
  },
);

Cuando(exacto('El superadmin cambia una integración'), async ({ mundo }) => {
  const e = leer(mundo, 'seg16');
  exigirEstado(
    await api('PATCH', '/integraciones/correo', {
      token: e.superadmin.token,
      cuerpo: { config: { remitente_administrador: e.remitenteNuevo } },
    }),
    200,
  );
});

interface Registro {
  usuario_id: string | null;
  empresa_id: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  antes: unknown;
  despues: unknown;
  ip: string | null;
  creado_en: Date;
}

async function registrosDe(usuario: string, desde: Date): Promise<Registro[]> {
  return bd().registroAuditoria.findMany({
    where: { usuario_id: usuario, creado_en: { gte: desde } },
    orderBy: { creado_en: 'asc' },
  });
}

/** El único registro de la acción; falla si no hay o si hay más de uno. */
function unico(registros: Registro[], accion: string): Registro {
  const deLaAccion = registros.filter((r) => r.accion === accion);
  expect(deLaAccion, `registros de ${accion}`).toHaveLength(1);
  return deLaAccion[0] as Registro;
}

Entonces(
  exacto('Hay un registro_auditoria por cada acción, con usuario_id, accion, entidad, ip y fecha'),
  async ({ mundo }) => {
    const e = leer(mundo, 'seg16');
    const hasta = new Date(Date.now() + 1000);
    const delAdmin = await registrosDe(e.andina.maria, e.desde);
    const delSuperadmin = await registrosDe(e.superadmin.id, e.desde);
    const esperados: [Registro[], string, string, string | null][] = [
      [delAdmin, 'login', 'usuario', e.andina.maria],
      [delAdmin, 'usuario.cambiar_rol', 'usuario', e.trabajador],
      [delAdmin, 'usuario.importar', 'importacion_usuarios', null],
      [delAdmin, 'calificacion.exportar', 'exportacion', null],
      [delAdmin, 'sede.eliminar', 'sede', e.sedeVacia],
      [delSuperadmin, 'integracion.editar', 'integracion', null],
    ];
    for (const [registros, accion, entidad, entidadId] of esperados) {
      const r = unico(registros, accion);
      expect(r.entidad, accion).toBe(entidad);
      if (entidadId !== null) expect(r.entidad_id, accion).toBe(entidadId);
      else expect(r.entidad_id, accion).not.toBeNull();
      expect(r.ip, accion).toMatch(IP_LOCAL);
      expect(r.creado_en.getTime(), accion).toBeGreaterThanOrEqual(e.desde.getTime());
      expect(r.creado_en.getTime(), accion).toBeLessThanOrEqual(hasta.getTime());
    }
    // Las acciones del admin quedan con su empresa; el cambio de la integración es de plataforma.
    for (const r of delAdmin) expect(r.empresa_id, r.accion).toBe(e.andina.empresa);
  },
);

Entonces(exacto('Los cambios guardan los valores antes y después'), async ({ mundo }) => {
  const e = leer(mundo, 'seg16');
  const delAdmin = await registrosDe(e.andina.maria, e.desde);
  const rol = unico(delAdmin, 'usuario.cambiar_rol');
  const clavesDe = (v: unknown) =>
    (v as { roles: { clave: string }[] }).roles.map((x) => x.clave).sort();
  expect(clavesDe(rol.antes)).toEqual(['trabajador']);
  expect(clavesDe(rol.despues)).toEqual(['supervisor', 'trabajador']);
  const sede = unico(delAdmin, 'sede.eliminar');
  expect(sede.antes).toEqual({ nombre: 'Almacén Ate' });
  expect(sede.despues).toEqual({ eliminado: true });
  const integracion = unico(await registrosDe(e.superadmin.id, e.desde), 'integracion.editar');
  expect(integracion.antes).toMatchObject({ remitente_administrador: e.remitenteAntes });
  expect(integracion.despues).toMatchObject({ remitente_administrador: e.remitenteNuevo });
});

// ── CP-SEG-17 · La auditoría no se altera y se conserva 2 años (RN-SEG-12, #102) ────────────────

interface Seg17 {
  id: string;
  creado: Date;
  errores: { update: string | null; delete: string | null };
  depuracion: { eliminados: number };
}

Dado(exacto('un registro de auditoría creado hace 23 meses'), async ({ mundo }) => {
  const entidad = randomUUID();
  // creado_en lo fija la base al insertar (trigger registro_auditoria_fecha_servidor). Para crear un
  // registro antiguo, el dueño de la tabla apaga el trigger solo dentro de esta transacción: el
  // ALTER TABLE bloquea la tabla hasta el COMMIT y nadie más ve el trigger apagado.
  const [fila] = await bd().$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      'ALTER TABLE registro_auditoria DISABLE TRIGGER registro_auditoria_fecha_servidor',
    );
    const filas = await tx.$queryRaw<{ id: string; creado_en: Date }[]>`
      INSERT INTO registro_auditoria (accion, entidad, entidad_id, despues, creado_en)
      VALUES ('login', 'usuario', ${entidad}::uuid, '{"resultado": "exitoso"}'::jsonb,
              now() - interval '23 months')
      RETURNING id::text, creado_en`;
    await tx.$executeRawUnsafe(
      'ALTER TABLE registro_auditoria ENABLE TRIGGER registro_auditoria_fecha_servidor',
    );
    return filas;
  });
  if (fila === undefined) throw new Error('No se creó el registro de auditoría.');
  const meses = (Date.now() - fila.creado_en.getTime()) / (30.44 * 86_400_000);
  expect(meses).toBeGreaterThan(22.5);
  expect(meses).toBeLessThan(23.5);
  mundo.seg17 = {
    id: fila.id,
    creado: fila.creado_en,
    errores: { update: null, delete: null },
    depuracion: { eliminados: -1 },
  } satisfies Seg17;
});

/** Corre la sentencia con el rol de la aplicación (novit_app) y devuelve el error, o null. */
async function conRolDeLaApp(sql: string): Promise<string | null> {
  try {
    await ejecutarConAlcance(bd(), CONTEXTO_SISTEMA, (tx) => tx.$executeRawUnsafe(sql));
    return null;
  } catch (error) {
    return JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error);
  }
}

Cuando(
  exacto('Intenta modificarlo y borrarlo en la base con el rol de la aplicación'),
  async ({ mundo }) => {
    const e = leer(mundo, 'seg17');
    e.errores.update = await conRolDeLaApp(
      `UPDATE registro_auditoria SET accion = 'login.alterado', antes = NULL WHERE id = '${e.id}'`,
    );
    e.errores.delete = await conRolDeLaApp(`DELETE FROM registro_auditoria WHERE id = '${e.id}'`);
  },
);

Cuando(exacto('Corren los procesos automáticos de limpieza'), async ({ mundo }) => {
  const e = leer(mundo, 'seg17');
  // La depuración diaria de las 03:00 de Lima, corrida a mano con la base de la e2e.
  const { stdout } = await promisify(execFile)(process.execPath, [TAREA_DEPURACION], {
    cwd: resolve(import.meta.dirname, '../../../apps/api'),
    env: entornoTareas(),
    timeout: 90_000,
  });
  e.depuracion = JSON.parse(stdout.trim().split('\n').at(-1) ?? '{}') as Seg17['depuracion'];
  expect(e.depuracion.eliminados).toBeGreaterThanOrEqual(0);
});

Entonces(exacto('La base rechaza la modificación y el borrado'), ({ mundo }) => {
  const { errores } = leer(mundo, 'seg17');
  // UPDATE: el trigger de solo inserción; DELETE: novit_app no tiene ese permiso.
  expect(errores.update).toMatch(/42501|solo inserción|permission denied/i);
  expect(errores.delete).toMatch(/42501|solo inserción|permission denied/i);
});

Entonces(exacto('El registro sigue disponible'), async ({ mundo }) => {
  const e = leer(mundo, 'seg17');
  const fila = await bd().registroAuditoria.findUnique({ where: { id: e.id } });
  expect(fila).toMatchObject({ accion: 'login', entidad: 'usuario', antes: null });
  expect(fila?.despues).toEqual({ resultado: 'exitoso' });
  expect(fila?.creado_en.getTime()).toBe(e.creado.getTime());
});
