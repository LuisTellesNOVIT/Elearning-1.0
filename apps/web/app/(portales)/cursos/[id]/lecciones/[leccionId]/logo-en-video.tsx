'use client';
/**
 * Logo de la marca sobre los videos compartidos (T-179 #635). Los videos de los cursos de prevención
 * traen dibujado el logo de FeSeguros arriba a la izquierda, también en su portada; en otra aseguradora
 * que comparte esos cursos se tapa con el suyo, sin volver a grabar los videos.
 */
import { CLAVE_MARCA_PREDETERMINADA } from '@novit/reglas';
import { useMarca } from '../../../../../../components/marca';
import estilos from './logo-en-video.module.css';

const VIDEO_CON_LOGO = /\/videos-muestra\//;

export function LogoEnVideo({ url }: { url: string }) {
  const m = useMarca();
  // Los videos de salud de una IAFAS no llevan el logo de FeSeguros.
  if (m.clave === CLAVE_MARCA_PREDETERMINADA || m.tipo !== 'seguros' || m.logo === null)
    return null;
  if (!VIDEO_CON_LOGO.test(url)) return null;
  return (
    <div className={estilos.capa} data-testid="logo-en-video" aria-hidden="true">
      <div className={estilos.cuadro}>
        <span className={estilos.franja}>
          <img src={m.logo.blanco} alt="" width={m.logo.ancho} height={m.logo.alto} />
        </span>
      </div>
    </div>
  );
}
