'use client';
import { Alerta, CampoTexto, Etiqueta, Tarjeta } from '@novit/ui';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { ErrorApi, pedir } from '../../admin/usuarios/api';
import estilos from './perfil.module.css';

/**
 * Portal del trabajador › Perfil › Notificaciones: pantalla mínima de P-106 (#204) con el
 * interruptor «Acepto recibir mensajes por WhatsApp» y el celular sin editar (RN-NOT-05, decisión
 * #12; HU-S04 #75). La persona da o retira el consentimiento y queda la fecha y quién lo registró.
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
      <Tarjeta titulo="Notificaciones">
        <div className={estilos.contenido}>
          {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
          {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
          {datos !== null ? (
            <>
              <CampoTexto
                etiqueta="Celular"
                value={datos.celular ?? 'Sin celular registrado'}
                readOnly
                ayuda="Para cambiarlo, pide a tu administrador que lo actualice."
              />
              <div className={estilos.fila}>
                <span id="etiqueta-whatsapp" className={estilos.etiqueta}>
                  Acepto recibir mensajes por WhatsApp
                </span>
                <Etiqueta tono={datos.acepta_whatsapp ? 'exito' : 'neutro'}>
                  {datos.acepta_whatsapp ? 'Activo' : 'Inactivo'}
                </Etiqueta>
                <button
                  type="button"
                  role="switch"
                  aria-checked={datos.acepta_whatsapp}
                  aria-labelledby="etiqueta-whatsapp"
                  disabled={guardando}
                  className={
                    datos.acepta_whatsapp
                      ? `${estilos.interruptor} ${estilos.encendido}`
                      : estilos.interruptor
                  }
                  onClick={() => void cambiar(!datos.acepta_whatsapp)}
                >
                  <span className={estilos.perilla} aria-hidden="true" />
                </button>
              </div>
              <p className={estilos.nota}>
                {datos.celular !== null
                  ? 'Te enviamos por WhatsApp los avisos de tus cursos y certificados. Para dejar de recibirlos también puedes responder «BAJA».'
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
