// Comando de la semilla (etapa 0, #54; etapa 1, #164; etapa 2, #192; etapa 3, #223;
// etapa 4, #262): `pnpm --filter @novit/db semilla`.
// Usa DATABASE_URL y exige APP_ENTORNO=local o pruebas. Nunca se corre en producción.
// Corre como el usuario de DATABASE_URL, dueño de las tablas, que no está sujeto a la RLS (#52).
// También funciona dentro de `aplicarAlcance(tx, CONTEXTO_SISTEMA)` (semilla.integracion.test.ts).

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { avisoSuperadminSemilla, cargarSemillaEtapa0, verificarEntornoSemilla } from './semilla.js';
import { cargarSemillaEtapa1 } from './semilla-etapa-1.js';
import { cargarSemillaEtapa2 } from './semilla-etapa-2.js';
import { cargarSemillaEtapa3 } from './semilla-etapa-3.js';
import { cargarSemillaEtapa4 } from './semilla-etapa-4.js';

// Igual que prisma.config.ts: el .env de la raíz si existe. Las variables ya definidas en el entorno
// tienen prioridad sobre las del archivo.
const envRaiz = resolve(import.meta.dirname, '../../../../.env');
if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);

async function principal(): Promise<void> {
  verificarEntornoSemilla(process.env);
  // Los cursos de la etapa 1 llevan contenido «[MUESTRA]» (decisión #24).
  if (!contenidoMuestraPermitido(process.env)) {
    throw new Error('La semilla carga contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }
  const cliente = crearClientePrisma();
  try {
    const { resumen, etapa1, etapa2, etapa3, etapa4 } = await cliente.$transaction(
      async (tx) => ({
        resumen: await cargarSemillaEtapa0(tx),
        etapa1: await cargarSemillaEtapa1(tx),
        etapa2: await cargarSemillaEtapa2(tx),
        etapa3: await cargarSemillaEtapa3(tx),
        etapa4: await cargarSemillaEtapa4(tx),
      }),
      { timeout: 300_000 },
    );
    console.log(
      `Semilla de la etapa 0 cargada: ${resumen.aseguradoras} aseguradora, ${resumen.empresas} empresa, ` +
        `${resumen.sedes} sedes, ${resumen.puestos} puestos, ${resumen.trabajadores} trabajadores y ` +
        `${resumen.cuentas_de_gestion} cuentas de gestión.`,
    );
    console.log(
      `Semilla de la etapa 1 cargada: ${etapa1.categorias} categorías, ${etapa1.cursos} cursos «[MUESTRA]» ` +
        `con ${etapa1.lecciones} lecciones y ${etapa1.preguntas} preguntas, ${etapa1.matriculas} matrículas ` +
        `y ${etapa1.intentos} intentos de Empresa Andina.`,
    );
    console.log(
      `Semilla de la etapa 2 cargada: ${etapa2.certificados} certificados, ` +
        `${etapa2.recertificaciones} recertificaciones, ${etapa2.plantillas} plantillas y ` +
        `${etapa2.integraciones} integraciones (estados a la fecha de corte 04/12/2026).`,
    );
    console.log(
      `Semilla de la etapa 3 cargada: póliza con ${etapa3.planilla} trabajadores en planilla y ` +
        `${etapa3.activados_o_en_charla} activados o en charla (${etapa3.porcentaje} %), ` +
        `${etapa3.trabajadores_nuevos} trabajadores nuevos de Emifast, ${etapa3.solicitudes} solicitudes, ` +
        `${etapa3.envios_encuesta} envíos de encuesta con ${etapa3.respuestas_encuesta} respuestas y ` +
        `${etapa3.plantillas} plantillas.`,
    );
    console.log(
      `Semilla de la etapa 4 cargada: ${etapa4.comunidades} comunidades con ${etapa4.miembros} miembros, ` +
        `${etapa4.publicaciones} publicaciones (${etapa4.ocultas} ocultas por reportes) y ` +
        `${etapa4.comentarios} comentarios, ${etapa4.puntos} movimientos de puntos, ${etapa4.leads} leads ` +
        `y ${etapa4.plantillas} plantillas.`,
    );
    // Riesgo documentado de la cuenta superadmin de prueba (#143, B4).
    console.warn(avisoSuperadminSemilla());
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
