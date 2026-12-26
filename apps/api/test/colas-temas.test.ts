import { TEMA_SIN_ARRANQUE } from '../src/activacion/aseguradora/sin-arranque.tarea.js';
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TEMA_ACTIVACION_DIARIA,
  TEMA_ACTIVACION_SEGUIMIENTO,
} from '../src/activacion/empresa/activacion.tarea.js';
import { AppModule } from '../src/app.module.js';
import { TEMA_AVISOS_HECHO } from '../src/notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { TEMA_AVISOS } from '../src/notificaciones/avisos-programados/avisos-programados.tarea.js';
import { TEMA_AUTOMATIZACIONES } from '../src/notificaciones/automatizaciones/automatizaciones.tarea.js';
import { TEMA_DEPURACION_AUDITORIA } from '../src/auditoria/depuracion-auditoria.tarea.js';
import {
  ENTREGAS_EXPORTACION,
  TEMA_EXPORTACION_CALIFICACIONES,
} from '../src/certificacion/calificaciones/exportaciones.service.js';
import { TEMA_PDF_CERTIFICADO } from '../src/certificacion/certificados/certificados.service.js';
import { TEMA_VENCIMIENTOS } from '../src/certificacion/certificados/vencimientos.tarea.js';
import { ENTREGAS_ENCUESTAS, TEMA_ENCUESTAS } from '../src/encuestas/envios.service.js';
import { TEMA_CIERRE_INTENTOS } from '../src/evaluacion/cierre-intentos.tarea.js';
import {
  ENTREGAS_IMPORTACION_BANCO,
  TEMA_IMPORTACION_BANCO,
} from '../src/evaluacion/importaciones-banco.service.js';
import { ColasVercel } from '../src/infraestructura/colas/colas-vercel.js';
import {
  CONSUMIDORES_VERCEL,
  RUTAS_DE_ENTREGA,
} from '../src/infraestructura/colas/consumidores-vercel.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import {
  ENTREGAS_SCORM,
  TEMA_SCORM,
  TEMA_TRANSCODIFICACION,
} from '../src/cursos/gestion/recursos.service.js';
import { TEMA_IMPORTACION } from '../src/usuarios/importaciones.service.js';
import { TEMA_REPASOS } from '../src/repasos/repasos.tarea.js';
import { TEMA_ENVIO } from '../src/notificaciones/notificaciones.service.js';
import { ENTREGAS_REPORTES, TEMA_REPORTES } from '../src/reportes/exportaciones-reporte.service.js';
import { TEMA_MATRICULA_RUTAS } from '../src/rutas/matricula-rutas.service.js';
import { TEMA_LOTES_EMIFAST } from '../src/integraciones/emifast/lotes-emifast.service.js';
import {
  TEMA_RETORNO_EMIFAST,
  TEMA_SINCRONIZACION_EMIFAST,
} from '../src/integraciones/emifast/sincronizacion-emifast.service.js';
import { TEMA_LOGROS_DIARIA, TEMA_LOGROS_RACHA } from '../src/logros/logros.tarea.js';
import { TEMA_COTIZACION_LEADS } from '../src/leads/cotizacion-emifast.js';
import { configuracionDePrueba } from './utilidades.js';

// #141 (hallazgo A2 de la revisión de la etapa 0): en Vercel, un tema sin consumidor hacía que el
// alta con correo, el reenvío y la importación respondieran 500. La API ahora registra sus
// procesadores al arrancar, y ColasVercel rechaza cualquier tema sin ruta de entrega.

describe('Vercel Queues: todo tema registrado tiene ruta de entrega (#141)', () => {
  let cerrar: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await cerrar?.();
    cerrar = undefined;
  });

  it('la API arranca con ColasVercel y cada procesador que registra tiene consumidor', async () => {
    const send = vi.fn(() => Promise.resolve({ messageId: 'msg_1' }));
    const colas = new ColasVercel({ VERCEL: '1' }, RUTAS_DE_ENTREGA, { send });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(configuracionDePrueba())],
    })
      .overrideProvider(SERVICIO_COLAS)
      .useValue(colas)
      .compile();
    const app = modulo.createNestApplication({ logger: false });
    await app.init(); // registrarProcesador lanza si el tema no tiene ruta de entrega
    cerrar = () => app.close();

    const registrados = colas.temasRegistrados().sort();
    expect(registrados).toEqual(
      [
        TEMA_ENVIO,
        TEMA_IMPORTACION,
        TEMA_DEPURACION_AUDITORIA,
        TEMA_IMPORTACION_BANCO,
        TEMA_SCORM,
        TEMA_TRANSCODIFICACION,
        TEMA_CIERRE_INTENTOS,
        TEMA_EXPORTACION_CALIFICACIONES,
        TEMA_PDF_CERTIFICADO,
        TEMA_VENCIMIENTOS,
        TEMA_REPORTES,
        TEMA_ENCUESTAS,
        TEMA_MATRICULA_RUTAS,
        TEMA_AVISOS_HECHO,
        TEMA_AUTOMATIZACIONES,
        TEMA_LOTES_EMIFAST,
        TEMA_SINCRONIZACION_EMIFAST,
        TEMA_RETORNO_EMIFAST,
        TEMA_ACTIVACION_DIARIA,
        TEMA_ACTIVACION_SEGUIMIENTO,
        TEMA_SIN_ARRANQUE,
        TEMA_LOGROS_RACHA,
        TEMA_LOGROS_DIARIA,
        TEMA_COTIZACION_LEADS,
        TEMA_AVISOS,
        TEMA_REPASOS,
      ].sort(),
    );
    // Sin consumidores huérfanos: cada consumidor declarado tiene un procesador en la API.
    expect(CONSUMIDORES_VERCEL.map((c) => c.tema).sort()).toEqual(registrados);
    // M2: la depuración la dispara la programación de vercel.json; arrancar no encola nada.
    expect(send).not.toHaveBeenCalled();
  });

  it('un tema nuevo sin consumidor no se puede registrar ni encolar', async () => {
    const send = vi.fn(() => Promise.resolve({ messageId: 'msg_1' }));
    const colas = new ColasVercel({ VERCEL: '1' }, RUTAS_DE_ENTREGA, { send });
    expect(() => {
      colas.registrarProcesador('certificados-emision', () => Promise.resolve());
    }).toThrow(/«certificados-emision» no tiene ruta de entrega en Vercel/);
    await expect(colas.encolar('certificados-emision', {})).rejects.toThrow(
      /no tiene ruta de entrega/,
    );
    expect(send).not.toHaveBeenCalled();
  });
});

describe('T-36 (#266): la entrega que marca «fallida» llega antes del maxDeliveries del perfil', () => {
  const entregas = (tema: string) =>
    CONSUMIDORES_VERCEL.find((c) => c.tema === tema)?.entregasMaximas ?? 0;

  it.each([
    [TEMA_IMPORTACION_BANCO, ENTREGAS_IMPORTACION_BANCO],
    [TEMA_EXPORTACION_CALIFICACIONES, ENTREGAS_EXPORTACION],
    [TEMA_SCORM, ENTREGAS_SCORM],
    [TEMA_REPORTES, ENTREGAS_REPORTES],
    [TEMA_ENCUESTAS, ENTREGAS_ENCUESTAS],
  ])('«%s» marca «fallida» en la entrega %i', (tema, ultima) => {
    // Si fuera mayor, Vercel descartaría el mensaje antes y el trabajo quedaría a medias.
    expect(ultima).toBeLessThanOrEqual(entregas(tema));
    // La cola en memoria hace 3 entregas: tiene que alcanzar la que marca «fallida».
    expect(ultima).toBeLessThanOrEqual(3);
  });
});
