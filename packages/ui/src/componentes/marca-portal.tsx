/**
 * Logo y cabecera de marca del portal (RN-ORG-07, T-09 #56).
 *
 * La aseguradora define logo, colores y nombre «Escuela de Prevención». La empresa solo aporta
 * su logo y su nombre visible, que van en la ficha bajo el logo de la aseguradora (T-100 #489).
 * Los tipos no aceptan colores de la empresa.
 */
import {
  aseguradoraFeSeguros,
  inicialesEmpresa,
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
  const archivo = variante === 'blanco' ? aseguradora.logo_blanco_url : aseguradora.logo_url;
  // T-173 (#626): sin archivo de logo, el nombre en texto con el color de la marca.
  if (archivo === null) {
    return (
      <span
        className={`fs-logo fs-logo--texto${variante === 'blanco' ? ' fs-logo--blanco' : ''}`}
        style={{ fontSize: Math.round(alto * 0.86), lineHeight: `${String(alto)}px` }}
      >
        {aseguradora.razon_social}
      </span>
    );
  }
  const proporcion =
    aseguradora.logo_ancho !== undefined && aseguradora.logo_alto !== undefined
      ? aseguradora.logo_ancho / aseguradora.logo_alto
      : logosFeSeguros.ancho / logosFeSeguros.alto;
  return (
    <img
      className="fs-logo"
      src={archivo}
      alt={aseguradora.razon_social}
      width={Math.round(alto * proporcion)}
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
  /**
   * En la consola, de quién es la ficha (T-100 #489): `novit` (superadmin) muestra «NOVIT Learning ·
   * Consola» y el portal de la aseguradora; `aseguradora` (admin de aseguradora), la aseguradora.
   */
  consola?: 'novit' | 'aseguradora';
}

interface DatosFicha {
  nombre: string;
  apoyo: string;
  iniciales: string;
  logo: { url: string; alt: string } | null;
}

function datosFicha(
  portal: Portal,
  empresa: EmpresaMarca | null | undefined,
  aseguradora: MarcaAseguradora,
  consola: 'novit' | 'aseguradora',
): DatosFicha {
  if (portal === 'consola' && consola === 'novit') {
    return {
      nombre: `${marca.operador} · Consola`,
      apoyo: `Portal ${aseguradora.razon_social}`,
      iniciales: inicialesEmpresa(marca.operador),
      logo: null,
    };
  }
  if (portal === 'consola' || !empresa) {
    return {
      nombre: aseguradora.razon_social,
      apoyo: aseguradora.nombre_portal,
      iniciales: inicialesEmpresa(aseguradora.razon_social),
      logo: null,
    };
  }
  // RN-ORG-07: la empresa solo aporta su logo y su nombre visible.
  const nombre = nombreVisibleEmpresa(empresa);
  return {
    nombre,
    apoyo: aseguradora.nombre_portal,
    iniciales: inicialesEmpresa(nombre),
    logo: empresa.logo_url ? { url: empresa.logo_url, alt: `Logo de ${nombre}` } : null,
  };
}

/**
 * Bloque de marca del menú lateral (T-100 #489, como en la muestra aprobada): el logo de la
 * aseguradora y, debajo, la ficha con el logo de la empresa (o sus iniciales) en un cuadro blanco,
 * su nombre visible en negrita y «Escuela de Prevención» como texto de apoyo.
 */
export function MarcaPortal({
  portal,
  empresa,
  aseguradora = aseguradoraFeSeguros,
  tema = 'claro',
  consola = 'novit',
}: MarcaPortalProps) {
  const ficha = datosFicha(portal, empresa, aseguradora, consola);
  return (
    <div className={tema === 'oscuro' ? 'fs-marca fs-marca--oscuro' : 'fs-marca'}>
      <LogoAseguradora
        aseguradora={aseguradora}
        alto={30}
        variante={tema === 'oscuro' ? 'blanco' : 'color'}
        diferido={tema === 'oscuro'}
      />
      <div className="fs-marca__ficha">
        <span className="fs-marca__cuadro">
          {ficha.logo ? (
            <img
              className="fs-marca__logo-empresa"
              src={ficha.logo.url}
              alt={ficha.logo.alt}
              width={26}
              height={26}
            />
          ) : (
            <span aria-hidden="true">{ficha.iniciales}</span>
          )}
        </span>
        <span className="fs-marca__textos">
          <span className="fs-marca__titulo">{ficha.nombre}</span>
          <span className="fs-marca__subtitulo">{ficha.apoyo}</span>
        </span>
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
