import { MARCAS } from '@novit/reglas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient, type TransaccionPrisma as Tx } from './index.js';
import { PLANTILLAS } from './semilla/datos-etapa-2.js';

// Migración de la etapa 2 (#192) en PostgreSQL: únicos de certificado (CP-CER-04, «UQ por emisión»)
// y de recertificación (CP-CER-05), el único de integracion por (tipo, aseguradora_id) de la decisión
// #133 (#152), los CHECK y la coherencia del certificado y la recertificación con su matrícula. Todo
// corre en transacciones que se deshacen; ids, RUC y documentos son propios de este archivo.

class Deshacer extends Error {}

const P = '00000000-0000-4000-8000-000000192';
const FESEGUROS = `${P}001`;
const SUR = `${P}002`;
const ANDINA = `${P}010`;
const AREQUIPA = `${P}020`;
const ROSA = `${P}011`;
const NORMA = `${P}012`;
const JOSE = `${P}021`;
const CATEGORIA = `${P}030`;
const SST = `${P}031`;
const EPP = `${P}032`;
const M_ROSA = `${P}101`;
const M_NORMA = `${P}102`;
const M_JOSE = `${P}103`;
const M_ROSA_EPP = `${P}104`;
const M_REC = `${P}105`;
const M_REC_OTRA = `${P}106`;
const C_ROSA = `${P}201`;
const C_NORMA = `${P}202`;

type Codigo = '23503' | '23505' | '23514';
const HASH = 'a'.repeat(64);

describe('Esquema de la etapa 2 en PostgreSQL (#192)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  async function enTransaccion(prueba: (tx: Tx) => Promise<void>): Promise<void> {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await datos(tx);
          await prueba(tx);
          throw new Deshacer();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }

  async function esperaRechazo(tx: Tx, sql: string, codigo: Codigo): Promise<void> {
    await tx.$executeRawUnsafe('SAVEPOINT intento');
    let error: unknown;
    try {
      await tx.$executeRawUnsafe(sql);
    } catch (e) {
      error = e;
    }
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT intento');
    expect(error, `debió fallar: ${sql}`).toBeDefined();
    const detalle = JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error);
    const patron = {
      '23503': /23503|foreign key/i,
      '23505': /23505|unique constraint/i,
      '23514': /23514|check constraint|violates check|RN-CER-05/i,
    }[codigo];
    expect(detalle).toMatch(patron);
  }

  async function datos(tx: Tx): Promise<void> {
    await tx.$executeRawUnsafe(`
      INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
      VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20192192191', 'Escuela de Prevención',
              'escuela.etapa2.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa'),
             ('${SUR}', 'Seguros del Sur S.A.', '20192192192', 'Prevención Sur',
              'sur.etapa2.prueba.pe', 'https://prueba.pe/sur.png', '#1F6F8B', 'activa')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
        ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20192192193', 'mineria', 'lead', 'activa'),
        ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20192192194', 'construccion', 'emifast', 'activa')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO usuario (id, empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                           debe_cambiar_password, estado, origen)
      VALUES ('${ROSA}', '${ANDINA}', 'dni', '48192001', 'Rosa', 'Quispe', false, 'activo', 'emifast'),
             ('${NORMA}', '${ANDINA}', 'dni', '48192002', 'Norma', 'Huamán', false, 'activo', 'emifast'),
             ('${JOSE}', '${AREQUIPA}', 'dni', '48192003', 'José', 'Mamani', false, 'activo', 'emifast')`);
    await tx.$executeRawUnsafe(
      `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Prueba T-23 esquema', 92)`,
    );
    await tx.$executeRawUnsafe(`
      INSERT INTO curso (id, empresa_id, categoria_id, codigo, titulo, descripcion, portada_url,
                         duracion_min, nivel, obligatorio, alto_riesgo, estado)
      VALUES ('${SST}', NULL, '${CATEGORIA}', 'TQS', 'Curso SST de prueba T-23', 'D', '/p.jpg', 60, 'basico', true, false, 'publicado'),
             ('${EPP}', NULL, '${CATEGORIA}', 'TQE', 'Curso EPP de prueba T-23', 'D', '/p.jpg', 60, 'basico', true, false, 'publicado')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO matricula (id, empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso, creado_en)
      VALUES ('${M_ROSA}', '${ANDINA}', '${ROSA}', '${SST}', 'admin', 'aprobado', 14.0, 1, now() - interval '1 year'),
             ('${M_NORMA}', '${ANDINA}', '${NORMA}', '${SST}', 'admin', 'aprobado', 14.0, 1, now() - interval '1 year'),
             ('${M_JOSE}', '${AREQUIPA}', '${JOSE}', '${SST}', 'admin', 'aprobado', 14.0, 1, now() - interval '1 year'),
             ('${M_ROSA_EPP}', '${ANDINA}', '${ROSA}', '${EPP}', 'admin', 'aprobado', 14.0, 1, now() - interval '1 year'),
             ('${M_REC}', '${ANDINA}', '${ROSA}', '${SST}', 'recertificacion', 'no_iniciado', 14.0, 1, now()),
             ('${M_REC_OTRA}', '${ANDINA}', '${ROSA}', '${EPP}', 'admin', 'no_iniciado', 14.0, 1, now())`);
    await tx.$executeRawUnsafe(certificado(C_ROSA, M_ROSA, ROSA, SST, 'FS-TQS-2026-7KQ2M9XA'));
    await tx.$executeRawUnsafe(certificado(C_NORMA, M_NORMA, NORMA, SST, 'FS-TQS-2026-8M3N4P5Q'));
  }

  const certificado = (
    id: string | null,
    matricula: string,
    usuario: string,
    curso: string,
    codigo: string,
    empresa = ANDINA,
    extra: { nota?: string; hash?: string; emitido?: string; vence?: string } = {},
  ) => `
    INSERT INTO certificado (${id === null ? '' : 'id, '}empresa_id, matricula_id, usuario_id, curso_id, codigo, nota,
                             emitido_en, vence_en, estado, pdf_key, hash_verificacion)
    VALUES (${id === null ? '' : `'${id}', `}'${empresa}', '${matricula}', '${usuario}', '${curso}', '${codigo}',
            ${extra.nota ?? '17.0'}, '${extra.emitido ?? '2026-01-10'}', '${extra.vence ?? '2027-01-10'}', 'vigente',
            'certificados/${codigo}.pdf', '${extra.hash ?? HASH}')`;

  it('existen los índices de la etapa 2 y el nuevo único de integracion (#152)', async () => {
    const filas = await cliente.$queryRaw<{ nombre: string; definicion: string }[]>`
      SELECT indexname::text AS nombre, indexdef::text AS definicion FROM pg_indexes
      WHERE schemaname = 'public'`;
    const indices = new Map(filas.map((f) => [f.nombre, f.definicion]));
    const esperados: Record<string, RegExp> = {
      certificado_codigo_key: /UNIQUE INDEX .* \(codigo\)$/,
      certificado_matricula_id_key: /UNIQUE INDEX .* \(matricula_id\)$/,
      certificado_vence_en_idx: /INDEX .* \(vence_en\)$/,
      certificado_estado_idx: /INDEX .* \(estado\)$/,
      recertificacion_certificado_anterior_id_key: /UNIQUE INDEX .* \(certificado_anterior_id\)$/,
      recertificacion_matricula_nueva_id_key: /UNIQUE INDEX .* \(matricula_nueva_id\)$/,
      // P-113 (#212): desde la migración de la etapa 3 (T-25 #223) el único es (clave, canal).
      plantilla_mensaje_clave_canal_key: /UNIQUE INDEX .* \(clave, canal\)$/,
      envio_mensaje_estado_idx: /INDEX .* \(estado\)$/,
      integracion_tipo_aseguradora_id_key:
        /UNIQUE INDEX .* \(tipo, aseguradora_id\) NULLS NOT DISTINCT$/,
    };
    for (const [nombre, patron] of Object.entries(esperados)) {
      expect(indices.get(nombre), nombre).toMatch(patron);
    }
    expect(indices.has('integracion_tipo_key')).toBe(false);
  });

  it('CP-CER-04: la base rechaza un código repetido o con otro formato', async () => {
    await enTransaccion(async (tx) => {
      await esperaRechazo(
        tx,
        certificado(null, M_JOSE, JOSE, SST, 'FS-TQS-2026-7KQ2M9XA', AREQUIPA),
        '23505',
      );
      for (const codigo of [
        'FS-TQS-2026-2041', // el formato viejo de 4 dígitos
        'FS-TQS-2026-7KQ2M9XI', // I no es Crockford
        'FS-TQS-2026-7kq2m9xa', // minúsculas
        'FS-T-2026-7KQ2M9XA', // código de curso de 1 carácter
        'XX-TQS-2026-7KQ2M9XA',
      ]) {
        await esperaRechazo(tx, certificado(null, M_JOSE, JOSE, SST, codigo, AREQUIPA), '23514');
      }
      // Con un código válido y nuevo, sí.
      await tx.$executeRawUnsafe(
        certificado(null, M_JOSE, JOSE, SST, 'FS-TQS-2026-0123ABCD', AREQUIPA),
      );
    });
  });

  it('RN-CER-03 (T-172 #625): la base acepta y verifica el prefijo de cada marca del registro', async () => {
    for (const { prefijoCertificado: prefijo } of Object.values(MARCAS)) {
      await enTransaccion(async (tx) => {
        const codigo = `${prefijo}-TQS-2026-0123ABCE`;
        await tx.$executeRawUnsafe(certificado(null, M_JOSE, JOSE, SST, codigo, AREQUIPA));
        expect(
          await tx.$queryRawUnsafe(`SELECT codigo FROM verificar_certificado('${codigo}')`),
        ).toEqual([{ codigo }]);
      });
    }
  });

  it('«UQ por emisión»: un segundo certificado de la misma matrícula se rechaza', async () => {
    await enTransaccion(async (tx) => {
      await esperaRechazo(
        tx,
        certificado(null, M_ROSA, ROSA, SST, 'FS-TQS-2026-9ZZZZZZZ'),
        '23505',
      );
    });
  });

  it('el certificado es de la empresa, el trabajador y el curso de su matrícula (FK compuesta)', async () => {
    await enTransaccion(async (tx) => {
      // Otra empresa, otro trabajador u otro curso que los de la matrícula.
      await esperaRechazo(
        tx,
        certificado(null, M_ROSA_EPP, ROSA, EPP, 'FS-TQE-2026-11111111', AREQUIPA),
        '23503',
      );
      await esperaRechazo(
        tx,
        certificado(null, M_ROSA_EPP, NORMA, EPP, 'FS-TQE-2026-22222222'),
        '23503',
      );
      await esperaRechazo(
        tx,
        certificado(null, M_ROSA_EPP, ROSA, SST, 'FS-TQS-2026-33333333'),
        '23503',
      );
    });
  });

  it('CHECK: nota de 0 a 20, hash SHA-256 y vence después de emitirse', async () => {
    await enTransaccion(async (tx) => {
      const otro = (extra: Parameters<typeof certificado>[6]) =>
        certificado(null, M_ROSA_EPP, ROSA, EPP, 'FS-TQE-2026-44444444', ANDINA, extra);
      await esperaRechazo(tx, otro({ nota: '20.5' }), '23514');
      await esperaRechazo(tx, otro({ hash: 'Z'.repeat(64) }), '23514');
      await esperaRechazo(tx, otro({ emitido: '2026-02-01', vence: '2026-02-01' }), '23514');
      await esperaRechazo(
        tx,
        `INSERT INTO plantilla_mensaje (clave, canal, asunto, cuerpo, activa)
         VALUES ('prueba_t23_whatsapp', 'whatsapp', 'Asunto', 'Cuerpo', false)`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO reporte_programado (empresa_id, tipo, frecuencia, formato, destinatarios, canal, proxima_ejecucion)
         VALUES ('${ANDINA}', 'avance', 'semanal', 'pdf', '{}', 'correo', now())`,
        '23514',
      );
    });
  });

  it('CP-CER-05: una sola recertificación por certificado y por matrícula nueva', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`
        INSERT INTO recertificacion (certificado_anterior_id, matricula_nueva_id, generada_en)
        VALUES ('${C_ROSA}', '${M_REC}', now())`);
      // Segunda corrida del job: otra recertificación del mismo certificado.
      await tx.$executeRawUnsafe(`
        INSERT INTO matricula (id, empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
        VALUES ('${P}107', '${ANDINA}', '${ROSA}', '${SST}', 'recertificacion', 'vencido', 14.0, 1)`);
      await esperaRechazo(
        tx,
        `INSERT INTO recertificacion (certificado_anterior_id, matricula_nueva_id, generada_en)
         VALUES ('${C_ROSA}', '${P}107', now())`,
        '23505',
      );
    });
  });

  it('RN-CER-05: la matrícula nueva es del mismo trabajador y curso, con origen recertificacion', async () => {
    await enTransaccion(async (tx) => {
      // De otro trabajador (la de Rosa para el certificado de Norma).
      await esperaRechazo(
        tx,
        `INSERT INTO recertificacion (certificado_anterior_id, matricula_nueva_id, generada_en)
         VALUES ('${C_NORMA}', '${M_REC}', now())`,
        '23514',
      );
      // Con otro origen.
      await esperaRechazo(
        tx,
        `INSERT INTO recertificacion (certificado_anterior_id, matricula_nueva_id, generada_en)
         VALUES ('${C_ROSA}', '${M_REC_OTRA}', now())`,
        '23514',
      );
      // La misma matrícula del certificado.
      await esperaRechazo(
        tx,
        `INSERT INTO recertificacion (certificado_anterior_id, matricula_nueva_id, generada_en)
         VALUES ('${C_ROSA}', '${M_ROSA}', now())`,
        '23514',
      );
    });
  });

  it('decisión #133 (#152): una fila de plataforma por tipo y una de Emifast por aseguradora', async () => {
    await enTransaccion(async (tx) => {
      const integracion = (tipo: string, aseguradora: string | null) => `
        INSERT INTO integracion (tipo, aseguradora_id, activa, config, secretos_cifrados, estado)
        VALUES ('${tipo}', ${aseguradora === null ? 'NULL' : `'${aseguradora}'`}, false, '{}', ''::bytea, 'desactivada')`;
      await tx.$executeRawUnsafe(
        `DELETE FROM integracion_flujo WHERE integracion_id IN (SELECT id FROM integracion)`,
      );
      await tx.$executeRawUnsafe(`DELETE FROM integracion`);
      for (const tipo of ['correo', 'whatsapp', 'token_2fa']) {
        await tx.$executeRawUnsafe(integracion(tipo, null));
        await esperaRechazo(tx, integracion(tipo, null), '23505');
      }
      await tx.$executeRawUnsafe(integracion('emifast', FESEGUROS));
      await tx.$executeRawUnsafe(integracion('emifast', SUR));
      await esperaRechazo(tx, integracion('emifast', FESEGUROS), '23505');
    });
  });

  it('envio_mensaje: con empresa y usuario, el usuario es de esa empresa; intentos de 0 a 4', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`
        INSERT INTO plantilla_mensaje (id, clave, canal, asunto, cuerpo, activa)
        VALUES ('${P}301', 'prueba_t23', 'correo', 'Asunto', 'Hola, {{nombre}}', true)`);
      const envio = (empresa: string | null, usuario: string | null, intentos = 0) => `
        INSERT INTO envio_mensaje (empresa_id, usuario_id, plantilla_id, canal, destino, estado, intentos)
        VALUES (${empresa === null ? 'NULL' : `'${empresa}'`}, ${usuario === null ? 'NULL' : `'${usuario}'`},
                '${P}301', 'correo', 'rosa@prueba.pe', 'en_cola', ${intentos})`;
      await tx.$executeRawUnsafe(envio(ANDINA, ROSA));
      await tx.$executeRawUnsafe(envio(null, null));
      await esperaRechazo(tx, envio(AREQUIPA, ROSA), '23503');
      await esperaRechazo(tx, envio(ANDINA, ROSA, 5), '23514');
      // P-104 (#202): el estado cancelado existe.
      await tx.$executeRawUnsafe(
        `UPDATE envio_mensaje SET estado = 'cancelado' WHERE plantilla_id = '${P}301'`,
      );
    });
  });
});

describe('Catálogo de plantillas en todo ambiente (T-24, #193)', () => {
  it('la migración crea las plantillas de la semilla con sus mismos textos, sin cargar la semilla', async () => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    const cliente = crearClientePrisma(url);
    try {
      const filas = await cliente.plantillaMensaje.findMany({
        where: { clave: { in: PLANTILLAS.map((p) => p.clave) } },
        select: { clave: true, canal: true, asunto: true, cuerpo: true, activa: true },
      });
      // P-113 (#212): una por clave y canal.
      const porClave = new Map(filas.map((f) => [`${f.clave}|${f.canal}`, f]));
      for (const p of PLANTILLAS) {
        expect(porClave.get(`${p.clave}|${p.canal}`), p.clave).toEqual({
          clave: p.clave,
          canal: p.canal,
          asunto: p.asunto,
          cuerpo: p.cuerpo,
          activa: p.activa,
        });
      }
    } finally {
      await cliente.$disconnect();
    }
  });
});

describe('Integraciones de la plataforma en todo ambiente (HU-S04, #75)', () => {
  it('la migración crea las filas de correo, WhatsApp y token de seguridad de la plataforma', async () => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    const cliente = crearClientePrisma(url);
    try {
      const plataforma = await cliente.integracion.findMany({
        where: { aseguradora_id: null },
        select: { tipo: true },
      });
      expect(plataforma.map((f) => f.tipo).sort()).toEqual(['correo', 'token_2fa', 'whatsapp']);
    } finally {
      await cliente.$disconnect();
    }
  });
});
