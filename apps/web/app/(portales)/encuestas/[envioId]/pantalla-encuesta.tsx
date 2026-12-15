'use client';
/**
 * Encuesta dentro de la plataforma (HU-T07, #84; CP-ENC-18): GET · POST /me/encuestas/{envio_id},
 * con canal_respuesta = plataforma. Lo ajeno o inexistente responde 404 (RN-ENC-11); respondida o
 * vencida, 410 con el aviso de RN-ENC-06.
 */
import { Alerta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EncuestaCerrada, FormularioEncuesta } from '../../../../components/encuesta';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  abrirPropia,
  type EncuestaParaResponder,
  responderPropia,
} from '../../../../lib/encuestas';

export function PantallaEncuesta({ envioId }: { envioId: string }) {
  return (
    <PortalConSesion portal="trabajador" titulo="Encuesta de satisfacción">
      {() => <Encuesta envioId={envioId} />}
    </PortalConSesion>
  );
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'ok'; encuesta: EncuestaParaResponder }
  | { tipo: 'cerrada'; mensaje: string }
  | { tipo: 'error'; mensaje: string };

function Encuesta({ envioId }: { envioId: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  useEffect(() => {
    let vigente = true;
    void abrirPropia(envioId).then((r) => {
      if (!vigente) return;
      if (r.ok) setEstado({ tipo: 'ok', encuesta: r.datos });
      else if (r.estado === 410) setEstado({ tipo: 'cerrada', mensaje: r.error.mensaje });
      else
        setEstado({
          tipo: 'error',
          mensaje: r.estado === 404 ? 'Esta encuesta no existe o no es tuya.' : r.error.mensaje,
        });
    });
    return () => {
      vigente = false;
    };
  }, [envioId]);

  switch (estado.tipo) {
    case 'cargando':
      return (
        <p role="status" aria-busy="true">
          Abriendo la encuesta…
        </p>
      );
    case 'error':
      return (
        <>
          <Alerta tono="advertencia">{estado.mensaje}</Alerta>
          <p>
            <Link href="/certificados">Ir a Mis certificados</Link>
          </p>
        </>
      );
    case 'cerrada':
      return <EncuestaCerrada mensaje={estado.mensaje} />;
    case 'ok':
      return (
        <FormularioEncuesta
          encuesta={estado.encuesta}
          enviar={(cuerpo) => responderPropia(envioId, cuerpo)}
        />
      );
  }
}
