/**
 * Logo y cabecera de marca del portal (RN-ORG-07, T-09 #56).
 *
 * La aseguradora define logo, colores y nombre «Escuela de Prevención». La empresa solo aporta
 * su logo, que va junto al de la aseguradora, y su nombre visible, que va como texto
 * secundario. Los tipos no aceptan colores de la empresa.
 */
import {
  aseguradoraFeSeguros,
  logosFeSeguros,
  marca,
  nombreVisibleEmpresa,
  type EmpresaMarca,
  type MarcaAseguradora,
} from '../marca.js';
import type { Portal } from '../menus.js';

export interface LogoAseguradoraProps {
  /** `blanco` para fondos oscuros o fotos (login). */
  variante?: 'color' | 'blanco';
  /** Alto en píxeles; el ancho se calcula con la proporción real del archivo. */
  alto?: number;
  aseguradora?: MarcaAseguradora;
  /**
   * Carga diferida (`loading="lazy"`) para un logo que puede estar oculto, como el de la portada del
   * login en el celular: oculto no se descarga (bug #400).
   */
  diferido?: boolean;
}

export function LogoAseguradora({
  variante = 'color',
  alto = 34,
  aseguradora = aseguradoraFeSeguros,
  diferido = false,
}: LogoAseguradoraProps) {
  const ancho = Math.round((alto * logosFeSeguros.ancho) / logosFeSeguros.alto);
  return (
    <img
      className="fs-logo"
      src={variante === 'blanco' ? aseguradora.logo_blanco_url : aseguradora.logo_url}
      alt={aseguradora.razon_social}
      width={ancho}
      height={alto}
      {...(diferido ? { loading: 'lazy' as const } : {})}
    />
  );
}

export interface MarcaPortalProps {
  portal: Portal;
  /** Empresa del usuario (portales del trabajador y del admin). */
  empresa?: EmpresaMarca | null;
  aseguradora?: MarcaAseguradora;
  /**
   * `oscuro`: sobre el menú lateral azul noche (T-92 #470), con el logo blanco en carga diferida
   * para que el celular, donde el menú está oculto, no lo descargue (bug #400).
   */
  tema?: 'claro' | 'oscuro';
}

/** Bloque de marca del menú lateral: logos, nombre del portal y nombre de la empresa. */
export function MarcaPortal({
  portal,
  empresa,
  aseguradora = aseguradoraFeSeguros,
  tema = 'claro',
}: MarcaPortalProps) {
  const enConsola = portal === 'consola';
  const titulo = enConsola ? `${marca.operador} · Consola` : aseguradora.nombre_portal;
  const subtitulo = enConsola
    ? `Portal ${aseguradora.razon_social}`
    : empresa
      ? nombreVisibleEmpresa(empresa)
      : null;
  const logoEmpresa = !enConsola && empresa?.logo_url ? empresa.logo_url : null;

  return (
    <div className={tema === 'oscuro' ? 'fs-marca fs-marca--oscuro' : 'fs-marca'}>
      <div className="fs-marca__logos">
        <LogoAseguradora
          aseguradora={aseguradora}
          variante={tema === 'oscuro' ? 'blanco' : 'color'}
          diferido={tema === 'oscuro'}
        />
        {logoEmpresa && empresa ? (
          <img
            className="fs-marca__logo-empresa"
            src={logoEmpresa}
            alt={`Logo de ${nombreVisibleEmpresa(empresa)}`}
            height={26}
          />
        ) : null}
      </div>
      <div>
        <p className="fs-marca__titulo">{titulo}</p>
        {subtitulo ? <p className="fs-marca__subtitulo">{subtitulo}</p> : null}
      </div>
    </div>
  );
}

/** Pie obligatorio del portal (documento funcional, sección 1). */
export function PieOperador() {
  return (
    <p className="fs-pie-operador">
      Plataforma operada por <strong>{marca.operador}</strong>
    </p>
  );
}
