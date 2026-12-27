'use client';
/**
 * Recordatorio manual del admin (RN-NOT-07; T-79 #434; P-178 #433 punto 1; P-180 #443): el cliente
 * de POST /recordatorios, compartido por Usuarios («Enviar recordatorio»), Reportes («Recordar a
 * todos» y 💬) y Certificados («Recordar a los pendientes»), y el aviso con el resultado.
 *
 * El mensaje es fijo (sin texto libre) y el canal lo decide RN-NOT-01: los botones no prometen
 * WhatsApp. Más de 500 personas se envían en tandas de 500.
 */
import { enTandas } from '@novit/reglas';
import { useTexto } from '../../components/marca';
import { Alerta } from '@novit/ui';
import { pedir } from './usuarios/api';

export interface OmitidoRecordatorio {
  usuario_id: string;
  nombre: string;
  motivo: string;
}

export interface ResultadoRecordatorios {
  enviados: number;
  omitidos: OmitidoRecordatorio[];
  /** De 21:00 a 07:00 de Lima salen a las 07:00 (RN-NOT-02). */
  en_espera: boolean;
}

/** Envía el recordatorio a las personas indicadas, en tandas de 500, y junta los resultados. */
export async function enviarRecordatorios(
  usuarioIds: readonly string[],
): Promise<ResultadoRecordatorios> {
  const total: ResultadoRecordatorios = { enviados: 0, omitidos: [], en_espera: false };
  for (const tanda of enTandas([...new Set(usuarioIds)])) {
    const r = await pedir<ResultadoRecordatorios>('/recordatorios', {
      method: 'POST',
      body: JSON.stringify({ usuario_ids: tanda }),
    });
    total.enviados += r.enviados;
    total.omitidos.push(...r.omitidos);
    total.en_espera ||= r.en_espera;
  }
  return total;
}

const trabajadores = (n: number): string =>
  n === 1 ? '1 trabajador' : `${n.toLocaleString('es-PE')} trabajadores`;

/**
 * «¿Enviar un recordatorio a 3 trabajadores?» (P-180, punto 6). `detalle` va después de
 * «trabajador» o «trabajadores», en singular y plural: [' atrasado o vencido', ' atrasados o vencidos'].
 */
export const preguntaRecordatorio = (n: number, detalle: readonly [string, string] = ['', '']) =>
  `¿Enviar un recordatorio a ${trabajadores(n)}${n === 1 ? detalle[0] : detalle[1]}? Les recordará completar sus cursos pendientes.`;

/** Título del aviso con el resultado. */
export function tituloRecordatorio(r: ResultadoRecordatorios): string {
  if (r.enviados === 0) return 'No se envió ningún recordatorio.';
  const base = `Enviamos el recordatorio a ${trabajadores(r.enviados)}.`;
  return r.en_espera ? `${base} Saldrá a las 07:00 (hora de Lima).` : base;
}

/** Aviso con lo enviado y, si hubo, a quién no se envió y por qué. */
export function AvisoRecordatorio({ resultado }: { resultado: ResultadoRecordatorios }) {
  const tx = useTexto();
  const { omitidos } = resultado;
  return (
    <Alerta
      tono={resultado.enviados === 0 || omitidos.length > 0 ? 'advertencia' : 'exito'}
      titulo={tx(tituloRecordatorio(resultado))}
    >
      {omitidos.length > 0 ? (
        <>
          No se envió a:
          <ul>
            {omitidos.map((o) => (
              <li key={o.usuario_id}>
                {o.nombre}: {o.motivo}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Alerta>
  );
}
