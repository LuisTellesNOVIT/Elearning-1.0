'use client';
import { Alerta, Casilla, Etiqueta, Tarjeta } from '@novit/ui';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { ErrorApi, pedir } from '../../admin/usuarios/api';
import estilos from './perfil.module.css';

/**
 * Portal del trabajador › Perfil (prototipo: «Preferencias de notificación»). Por ahora solo el
 * consentimiento de WhatsApp (RN-NOT-05, decisión #12; HU-S04 #75): la persona lo da o lo retira y
 * queda la fecha y quién lo registró. Los datos del perfil y el resto de preferencias llegan con
 * su historia.
 */
export function PantallaPerfil() {
  return (
    <PortalConSesion portal="trabajador" titulo="Perfil">
      {() => <Preferencias />}
    </PortalConSesion>
  );
}

interface PreferenciasApi {
  acepta_whatsapp: boolean;
  fecha_aceptacion_whatsapp: string | null;
  celular: string | null;
}

function Preferencias() {
  const [datos, setDatos] = useState<PreferenciasApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const montado = { valor: true };
    void (async () => {
      try {
        const r = await pedir<PreferenciasApi>('/me/preferencias');
        if (montado.valor) setDatos(r);
      } catch (e) {
        if (montado.valor) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar tus preferencias.');
        }
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, []);

  async function cambiar(acepta: boolean) {
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const r = await pedir<PreferenciasApi>('/me/preferencias', {
        method: 'PATCH',
        body: JSON.stringify({ acepta_whatsapp: acepta }),
      });
      setDatos(r);
      setAviso(
        acepta
          ? 'Listo. Te enviaremos los avisos por WhatsApp.'
          : 'Listo. Ya no te enviaremos mensajes por WhatsApp.',
      );
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos guardar tu preferencia.');
    } finally {
      setGuardando(false);
    }
  }

  if (datos === null && error === null) {
    return (
      <p role="status" aria-busy="true">
        Cargando tus preferencias…
      </p>
    );
  }
  return (
    <div className={estilos.pantalla}>
      <Tarjeta titulo="Preferencias de notificación">
        <div className={estilos.contenido}>
          {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
          {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
          {datos !== null ? (
            <>
              <div className={estilos.fila}>
                <Casilla
                  etiqueta="Notificaciones de WhatsApp"
                  checked={datos.acepta_whatsapp}
                  disabled={guardando}
                  onChange={(e) => void cambiar(e.target.checked)}
                />
                <Etiqueta tono={datos.acepta_whatsapp ? 'exito' : 'neutro'}>
                  {datos.acepta_whatsapp ? 'Activo' : 'Inactivo'}
                </Etiqueta>
              </div>
              <p className={estilos.nota}>
                {datos.celular !== null
                  ? `Te escribimos al ${datos.celular}. Para dejar de recibirlos también puedes responder «BAJA».`
                  : 'Para recibir WhatsApp necesitas un celular registrado. Pide a tu administrador que lo agregue.'}
              </p>
              {datos.acepta_whatsapp && datos.fecha_aceptacion_whatsapp !== null ? (
                <p className={estilos.nota}>
                  Aceptaste el{' '}
                  {new Date(datos.fecha_aceptacion_whatsapp).toLocaleDateString('es-PE', {
                    timeZone: 'America/Lima',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                  .
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      </Tarjeta>
    </div>
  );
}
