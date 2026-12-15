'use client';
/**
 * La encuesta pendiente dentro de la plataforma (HU-T07, #84; P-114 #213, RN-ENC-05): el botón
 * «Responder encuesta del curso (1 min)» al aprobar, junto a «Ver mi certificado» (decisión #156),
 * y el aviso «Cuéntanos tu experiencia» de Mis certificados mientras el envío esté pendiente.
 * Sin encuesta pendiente (inactiva, ya respondida o vencida) no se muestra nada.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { type EncuestaPendiente, encuestasPendientes } from '../lib/encuestas';
import estilos from './encuestas-pendientes.module.css';

function usePendientes(): EncuestaPendiente[] {
  const [pendientes, setPendientes] = useState<EncuestaPendiente[]>([]);
  useEffect(() => {
    let vigente = true;
    void encuestasPendientes().then((r) => {
      if (vigente && r.ok) setPendientes(r.datos.datos);
    });
    return () => {
      vigente = false;
    };
  }, []);
  return pendientes;
}

const enlaceDe = (p: EncuestaPendiente) => `/encuestas/${encodeURIComponent(p.envio_id)}`;

/** Al aprobar: el botón de la encuesta del curso, si tiene una pendiente (decisión #156). */
export function BotonEncuestaDelCurso({ cursoId }: { cursoId: string }) {
  const pendiente = usePendientes().find((p) => p.curso.id === cursoId);
  if (!pendiente) return null;
  return (
    <Link href={enlaceDe(pendiente)} className="fs-boton fs-boton--secundario">
      <span aria-hidden="true">📝</span> Responder encuesta del curso (1 min)
    </Link>
  );
}

/** Mis certificados: un aviso por cada encuesta pendiente. */
export function AvisosEncuesta() {
  const pendientes = usePendientes();
  if (pendientes.length === 0) return null;
  return (
    <ul className={estilos.lista} aria-label="Encuestas pendientes">
      {pendientes.map((p) => (
        <li key={p.envio_id} className={estilos.aviso}>
          <span className={estilos.icono} aria-hidden="true">
            📝
          </span>
          <div className={estilos.texto}>
            <p className={estilos.titulo}>Cuéntanos tu experiencia</p>
            <p className={estilos.detalle}>
              Completaste «{p.curso.titulo}». Responde{' '}
              {p.preguntas === 1 ? '1 pregunta rápida' : `${p.preguntas} preguntas rápidas`} (1 min)
              y ayúdanos a mejorar.
            </p>
          </div>
          <Link
            href={enlaceDe(p)}
            className={estilos.boton}
            aria-label={`Responder encuesta de ${p.curso.titulo}`}
          >
            Responder encuesta →
          </Link>
        </li>
      ))}
    </ul>
  );
}
