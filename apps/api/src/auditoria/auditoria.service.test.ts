import 'reflect-metadata';
import { Controller, Get, Global, Module, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  CONTEXTO_SISTEMA,
  type ClienteAuditoria,
  ejecutarConAlcance,
  type PrismaClient,
} from '@novit/db';
import type { Request } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configurarAplicacion } from '../aplicacion.js';
import { configuracionDePrueba } from '../../test/utilidades.js';
import { ColasMemoria } from '../infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../infraestructura/colas/servicio-colas.js';
import { AuditoriaModule } from './auditoria.module.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { AuditoriaService, type BaseAuditoria, ipDeSolicitud } from './auditoria.service.js';

// Servicio de auditoría de la API (#53, RN-SEG-12). La escritura real en PostgreSQL y el bloqueo
// de UPDATE/DELETE (salvo registros con más de 2 años) están probados en packages/db (auditoria.integracion.test.ts).

function clienteFalso() {
  const create = vi.fn().mockResolvedValue({});
  const cliente: ClienteAuditoria = { registroAuditoria: { create } };
  return { cliente, create };
}

/** Cliente de Prisma falso: `$transaction` entrega `tx` y anota el SET ROLE de ejecutarConAlcance. */
function prismaFalso(tx: ClienteAuditoria) {
  const roles: string[] = [];
  const transaccion = {
    ...tx,
    $executeRawUnsafe: (sql: string) => {
      roles.push(sql);
      return Promise.resolve(0);
    },
    $queryRaw: () => Promise.resolve([{}]),
  };
  const cliente = {
    $transaction: (trabajo: (t: typeof transaccion) => Promise<unknown>) => trabajo(transaccion),
  } as unknown as PrismaClient;
  return { cliente, roles };
}

/** `BaseDatos` sobre el cliente falso, con el mismo `ejecutarConAlcance` que la real. */
function baseFalsa(cliente: PrismaClient): BaseAuditoria {
  return {
    conContexto: (contexto, trabajo) => ejecutarConAlcance(cliente, contexto, trabajo),
    conSistema: (trabajo) => ejecutarConAlcance(cliente, CONTEXTO_SISTEMA, trabajo),
  };
}

async function crearServicio(cliente: PrismaClient): Promise<AuditoriaService> {
  @Global()
  @Module({
    providers: [
      // La depuración ($queryRaw) se prueba en depuracion-auditoria.tarea.test.ts.
      { provide: BaseDatos, useValue: baseFalsa(cliente) },
      { provide: SERVICIO_COLAS, useValue: new ColasMemoria() },
    ],
    exports: [BaseDatos, SERVICIO_COLAS],
  })
  class PrismaFalsoModule {}

  const modulo = await Test.createTestingModule({
    imports: [PrismaFalsoModule, AuditoriaModule],
  }).compile();
  return modulo.get(AuditoriaService);
}

describe('RN-SEG-12 · AuditoriaService', () => {
  const ANDINA = '00000000-0000-4000-8000-0000000000a1';

  it('registra actor, acción, antes, después e IP sin contraseñas ni secretos en la transacción de la acción', async () => {
    const general = clienteFalso();
    const accion = clienteFalso();
    const servicio = await crearServicio(prismaFalso(general.cliente).cliente);
    await servicio.registrar(
      {
        accion: 'usuario.cambiar_rol',
        entidad: 'usuario',
        entidad_id: '00000000-0000-4000-8000-0000000000b1',
        usuario_id: '00000000-0000-4000-8000-0000000000b2',
        empresa_id: ANDINA,
        antes: { roles: ['trabajador'], password_hash: '$argon2id$v=19$x' },
        despues: { roles: ['trabajador', 'supervisor'], pin: '123456' },
        ip: '::ffff:190.12.34.56',
      },
      accion.cliente,
    );
    expect(accion.create).toHaveBeenCalledWith({
      data: {
        accion: 'usuario.cambiar_rol',
        entidad: 'usuario',
        entidad_id: '00000000-0000-4000-8000-0000000000b1',
        usuario_id: '00000000-0000-4000-8000-0000000000b2',
        empresa_id: ANDINA,
        antes: { roles: ['trabajador'], password_hash: '[omitido]' },
        despues: { roles: ['trabajador', 'supervisor'], pin: '[omitido]' },
        ip: '190.12.34.56',
      },
    });
    expect(general.create).not.toHaveBeenCalled();
  });

  it('registrarEnAlcance escribe con el rol de la app y el contexto recibido (RLS de #52)', async () => {
    const tx = clienteFalso();
    const prisma = prismaFalso(tx.cliente);
    const servicio = await crearServicio(prisma.cliente);
    await servicio.registrarEnAlcance(
      { nivel: 'empresa', empresaId: ANDINA },
      { accion: 'calificacion.exportar', entidad: 'curso', empresa_id: ANDINA },
    );
    await servicio.registrarEnAlcance(CONTEXTO_SISTEMA, { accion: 'login', entidad: 'usuario' });
    expect(prisma.roles).toEqual(['SET LOCAL ROLE novit_app', 'SET LOCAL ROLE novit_app']);
    expect(tx.create).toHaveBeenCalledTimes(2);
  });

  it('registrarEnAlcance rechaza un contexto incompleto sin escribir nada', async () => {
    const tx = clienteFalso();
    const servicio = await crearServicio(prismaFalso(tx.cliente).cliente);
    await expect(
      servicio.registrarEnAlcance({ nivel: 'empresa' }, { accion: 'login', entidad: 'usuario' }),
    ).rejects.toThrow(/empresaId/);
    expect(tx.create).not.toHaveBeenCalled();
  });

  it('propaga el error si no se pudo registrar', async () => {
    const tx: ClienteAuditoria = {
      registroAuditoria: { create: vi.fn().mockRejectedValue(new Error('sin conexión')) },
    };
    const servicio = await crearServicio(prismaFalso(tx).cliente);
    await expect(
      servicio.registrarEnAlcance(CONTEXTO_SISTEMA, { accion: 'login', entidad: 'usuario' }),
    ).rejects.toThrow('sin conexión');
  });
});

describe('RN-SEG-12 · IP de la solicitud', () => {
  @Controller('sonda-ip')
  class SondaIpController {
    @Get()
    ip(@Req() req: Request): { ip: string | null } {
      return { ip: ipDeSolicitud(req) };
    }
  }

  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function levantar(extra: Record<string, string>): Promise<NestExpressApplication> {
    const modulo = await Test.createTestingModule({ controllers: [SondaIpController] }).compile();
    const creada = modulo.createNestApplication<NestExpressApplication>({ logger: false });
    configurarAplicacion(creada, { ...configuracionDePrueba(), ...extra });
    await creada.init();
    app = creada;
    return creada;
  }

  it('fuera de Vercel ignora X-Forwarded-For: nadie puede falsear su IP', async () => {
    const servidor = await levantar({});
    const respuesta = await request(servidor.getHttpServer())
      .get('/v1/sonda-ip')
      .set('X-Forwarded-For', '203.0.113.9');
    const { ip } = respuesta.body as { ip: string };
    expect(['127.0.0.1', '::1']).toContain(ip);
  });

  it('en Vercel toma la IP del cliente que reenvía el proxy', async () => {
    const servidor = await levantar({ VERCEL: '1' });
    const respuesta = await request(servidor.getHttpServer())
      .get('/v1/sonda-ip')
      .set('X-Forwarded-For', '190.12.34.56');
    expect(respuesta.body).toEqual({ ip: '190.12.34.56' });
  });

  it('un valor que no es IP queda nulo', () => {
    expect(ipDeSolicitud({ ip: undefined })).toBeNull();
    expect(ipDeSolicitud({ ip: 'desconocida' })).toBeNull();
  });
});
