'use client';
/**
 * Foto de perfil en «Mi perfil» (P-185 #464; T-89 #465): «Subir foto» o «Cambiar foto» abre el
 * selector de archivos; la foto elegida se recorta en cuadrado al centro en el navegador (hasta
 * 512 × 512, JPG) y se muestra en una ventana para confirmarla con «Guardar foto» (POST /me/foto).
 * T-111: la foto va dentro de un anillo con el avance del nivel y la cámara encima.
 * «Quitar foto» la borra (DELETE /me/foto) y vuelven las iniciales.
 */
import { Alerta, Avatar, Boton, Icono } from '@novit/ui';
import { type ChangeEvent, type CSSProperties, useEffect, useRef, useState } from 'react';
import { ErrorApi, pedir } from '../app/admin/usuarios/api';
import { errorDeFoto, recortarFoto } from '../lib/recorte-foto';
import estilos from './mi-perfil.module.css';

interface Vista {
  foto: Blob;
  url: string;
}

const mensajeDe = (e: unknown, porDefecto: string) =>
  e instanceof ErrorApi ? (e.campo('archivo') ?? e.message) : porDefecto;

export function FotoPerfil({
  nombre,
  foto,
  avance = null,
  alCambiar,
}: {
  nombre: string;
  foto: string | null;
  /** Avance del nivel (0 a 100) alrededor de la foto; null sin nivel. */
  avance?: number | null;
  alCambiar: (fotoUrl: string | null) => void;
}) {
  const selector = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [quitando, setQuitando] = useState(false);

  async function elegir(evento: ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    // Se limpia para que elegir otra vez el mismo archivo vuelva a disparar el cambio.
    evento.target.value = '';
    if (archivo === undefined) return;
    setError(null);
    setAviso(null);
    const invalida = errorDeFoto(archivo);
    if (invalida !== null) {
      setError(invalida);
      return;
    }
    try {
      const recortada = await recortarFoto(archivo);
      setVista({ foto: recortada, url: URL.createObjectURL(recortada) });
    } catch {
      setError('No pudimos leer la imagen. Prueba con otra foto JPG o PNG.');
    }
  }

  async function quitar() {
    setQuitando(true);
    setError(null);
    setAviso(null);
    try {
      await pedir('/me/foto', { method: 'DELETE' });
      alCambiar(null);
      setAviso('Listo. Quitamos tu foto.');
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos quitar tu foto.'));
    } finally {
      setQuitando(false);
    }
  }

  return (
    <div className={estilos.foto}>
      <input
        ref={selector}
        type="file"
        accept="image/jpeg,image/png"
        className={estilos.oculto}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void elegir(e)}
      />
      <div
        className={estilos.anillo}
        style={{ '--avance': `${String(avance ?? 0)}%` } as CSSProperties}
      >
        <Avatar nombre={nombre} foto={foto} tamano={136} className={estilos.avatarGrande} />
        <button
          type="button"
          className={estilos.botonCamara}
          aria-label={foto === null ? 'Subir foto' : 'Cambiar foto'}
          title={`${foto === null ? 'Subir foto' : 'Cambiar foto'}: JPG o PNG de hasta 5 MB. La recortamos en cuadrado.`}
          onClick={() => selector.current?.click()}
        >
          <Icono nombre="camara" tamano={20} />
        </button>
      </div>
      {foto !== null ? (
        <button
          type="button"
          className={estilos.botonFoto}
          disabled={quitando}
          aria-busy={quitando}
          onClick={() => void quitar()}
        >
          Quitar foto
        </button>
      ) : null}
      {error !== null ? (
        <p className={estilos.errorFoto} role="alert">
          {error}
        </p>
      ) : null}
      {aviso !== null ? (
        <p className={estilos.avisoFoto} role="status">
          {aviso}
        </p>
      ) : null}
      {vista === null ? null : (
        <VistaPrevia
          nombre={nombre}
          vista={vista}
          onGuardada={(url) => {
            alCambiar(url);
            setAviso('Listo. Guardamos tu foto.');
          }}
          onCerrar={() => {
            URL.revokeObjectURL(vista.url);
            setVista(null);
          }}
        />
      )}
    </div>
  );
}

/** Ventana con la foto recortada para confirmarla. */
function VistaPrevia({
  nombre,
  vista,
  onGuardada,
  onCerrar,
}: {
  nombre: string;
  vista: Vista;
  onGuardada: (url: string | null) => void;
  onCerrar: () => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Como DetalleResumen: se abre al montar y no se cierra en la limpieza (StrictMode).
  useEffect(() => {
    const v = ventana.current;
    if (v && !v.open) v.showModal();
  }, []);

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const formulario = new FormData();
      formulario.append('archivo', vista.foto, 'foto.jpg');
      const r = await pedir<{ foto_url: string | null }>('/me/foto', {
        method: 'POST',
        body: formulario,
      });
      onGuardada(r.foto_url);
      ventana.current?.close();
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos guardar tu foto.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <dialog
      ref={ventana}
      className={estilos.ventana}
      aria-labelledby="titulo-foto-perfil"
      onClose={onCerrar}
      onClick={(e) => {
        if (e.target === e.currentTarget && !guardando) ventana.current?.close();
      }}
    >
      <div className={estilos.ventanaContenido}>
        <h2 id="titulo-foto-perfil" className={estilos.ventanaTitulo}>
          Tu foto nueva
        </h2>
        {/* eslint-disable-next-line @next/next/no-img-element -- vista local (blob:), sin optimizar. */}
        <img
          className={estilos.vistaFoto}
          src={vista.url}
          alt={`Vista previa de la foto de ${nombre}`}
          width={200}
          height={200}
        />
        <p className={estilos.nota}>Así se verá en tu perfil y en la cabecera.</p>
        {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
        <div className={estilos.botones}>
          <Boton cargando={guardando} onClick={() => void guardar()}>
            Guardar foto
          </Boton>
          <Boton variante="texto" disabled={guardando} onClick={() => ventana.current?.close()}>
            Cancelar
          </Boton>
        </div>
      </div>
    </dialog>
  );
}
