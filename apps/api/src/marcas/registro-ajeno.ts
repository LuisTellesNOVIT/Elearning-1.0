import type { BaseDatos } from '../base-datos/base-datos.js';
import type { SolicitudConSesion } from '../seguridad/sesion.js';

/**
 * T-173 (#626) · RN-ORG-02: el superadmin escribe solo en registros de la compañía que envía en
 * `X-Marca`. Sus escrituras van con la RLS en «todo», así que el guard comprueba aquí la compañía de
 * cada registro que nombran la dirección, la consulta y el cuerpo.
 */
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Todos los UUID de un valor, a cualquier profundidad. */
export function identificadores(valor: unknown): string[] {
  if (typeof valor === 'string') return UUID.test(valor) ? [valor] : [];
  if (typeof valor !== 'object' || valor === null) return [];
  return Object.values(valor).flatMap(identificadores);
}

/**
 * ¿La escritura nombra un registro de una compañía distinta de `marcaId`? Un UUID es de un solo
 * registro, así que se busca en todas las tablas. Lo común (sin compañía) no cuenta como ajeno.
 */
export async function nombraRegistroAjeno(
  bd: BaseDatos,
  solicitud: SolicitudConSesion,
  marcaId: string,
): Promise<boolean> {
  const ids = [
    ...new Set(identificadores([solicitud.params, solicitud.query, solicitud.body as unknown])),
  ];
  if (ids.length === 0) return false;
  const filas = await bd.conSistema(
    (tx) => tx.$queryRaw<unknown[]>`
      WITH de_empresa AS (
        SELECT id AS empresa_id FROM empresa WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM usuario WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM sede WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM area WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM puesto WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM categoria_evaluacion WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM encuesta WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM solicitud_acceso WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM charla WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM automatizacion WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM reporte_programado WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM conexion_sso WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM certificado WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM matricula WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM recurso WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM ruta WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT empresa_id FROM comunidad WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT m.empresa_id FROM intento i JOIN matricula m ON m.id = i.matricula_id
          WHERE i.id = ANY(${ids}::uuid[])
        UNION ALL SELECT r.empresa_id FROM ruta_asignacion a JOIN ruta r ON r.id = a.ruta_id
          WHERE a.id = ANY(${ids}::uuid[])
        UNION ALL SELECT r.empresa_id FROM subtitulo s JOIN recurso r ON r.id = s.recurso_id
          WHERE s.id = ANY(${ids}::uuid[])
        UNION ALL SELECT c.empresa_id FROM publicacion p JOIN comunidad c ON c.id = p.comunidad_id
          WHERE p.id = ANY(${ids}::uuid[])
        UNION ALL SELECT c.empresa_id FROM comentario o JOIN publicacion p ON p.id = o.publicacion_id
          JOIN comunidad c ON c.id = p.comunidad_id WHERE o.id = ANY(${ids}::uuid[])
      ), de_curso AS (
        SELECT id AS curso_id FROM curso WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT curso_id FROM modulo WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT m.curso_id FROM leccion l JOIN modulo m ON m.id = l.modulo_id
          WHERE l.id = ANY(${ids}::uuid[])
        UNION ALL SELECT curso_id FROM banco_preguntas WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT b.curso_id FROM pregunta p JOIN banco_preguntas b ON b.id = p.banco_id
          WHERE p.id = ANY(${ids}::uuid[])
        UNION ALL SELECT b.curso_id FROM importacion_banco i JOIN banco_preguntas b ON b.id = i.banco_id
          WHERE i.id = ANY(${ids}::uuid[])
      ), duenio AS (
        SELECT e.aseguradora_id FROM de_empresa d JOIN empresa e ON e.id = d.empresa_id
        UNION ALL SELECT COALESCE(c.aseguradora_id, e.aseguradora_id) FROM de_curso d
          JOIN curso c ON c.id = d.curso_id LEFT JOIN empresa e ON e.id = c.empresa_id
        UNION ALL SELECT aseguradora_id FROM usuario WHERE id = ANY(${ids}::uuid[])
        UNION ALL SELECT aseguradora_id FROM lead WHERE id = ANY(${ids}::uuid[])
      )
      SELECT 1 FROM duenio WHERE aseguradora_id <> ${marcaId}::uuid
      UNION ALL SELECT 1 FROM de_curso d JOIN curso c ON c.id = d.curso_id
        JOIN aseguradora a ON a.id = ${marcaId}::uuid WHERE c.aseguradora_tipo <> a.tipo
      LIMIT 1`,
  );
  return filas.length > 0;
}
