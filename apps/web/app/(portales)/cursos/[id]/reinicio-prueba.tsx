'use client';
/**
 * «Volver a empezar (solo pruebas)» (RN-PRO-11, T-151 #586): deja el curso en 0 % para probarlo de
 * nuevo. Con `soloEvaluacion` es «Volver a rendir (solo pruebas)» (T-157 #594): conserva las lecciones
 * hechas y repite solo la evaluación, aunque esté aprobada o sin intentos. La API solo lo ofrece fuera de producción.
 */
import { Alerta, Boton, Ventana } from '@novit/ui';
import { useState } from 'react';
import { reiniciarCurso } from '../../../../lib/cursos';

export function ReinicioPrueba({
  cursoId,
  aprobado,
  soloEvaluacion = false,
  onReiniciado,
}: {
  cursoId: string;
  aprobado: boolean;
  soloEvaluacion?: boolean;
  onReiniciado: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cerrar = () => {
    setAbierta(false);
    setError(null);
  };

  async function alConfirmar() {
    setEnviando(true);
    setError(null);
    const r = await reiniciarCurso(cursoId, soloEvaluacion);
    setEnviando(false);
    if (!r.ok) {
      setError(r.error.mensaje);
      return;
    }
    cerrar();
    onReiniciado();
  }

  return (
    <>
      <Boton
        variante="secundario"
        onClick={() => {
          setAbierta(true);
        }}
      >
        {soloEvaluacion ? 'Volver a rendir (solo pruebas)' : 'Volver a empezar (solo pruebas)'}
      </Boton>
      <Ventana
        abierta={abierta}
        titulo={
          soloEvaluacion ? '¿Volver a rendir la evaluación?' : '¿Volver a empezar este curso?'
        }
        alCerrar={cerrar}
        descripcion={`${
          soloEvaluacion
            ? 'Tus lecciones siguen hechas y recuperas todos tus intentos.'
            : 'El curso queda en 0 %, con sus intentos completos y sin espera.'
        }${aprobado ? ' Tu certificado actual de este curso deja de valer.' : ''}`}
        acciones={
          <>
            <Boton variante="secundario" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton cargando={enviando} onClick={() => void alConfirmar()}>
              {soloEvaluacion ? 'Volver a rendir' : 'Volver a empezar'}
            </Boton>
          </>
        }
      >
        {error ? <Alerta tono="error">{error}</Alerta> : null}
      </Ventana>
    </>
  );
}
