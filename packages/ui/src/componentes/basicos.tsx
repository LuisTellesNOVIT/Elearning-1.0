/**
 * Componentes base con la marca FeSeguros (T-09, #56). No usan estado: sirven en componentes
 * de servidor y de cliente. Los estilos están en `estilos.css` (clases `fs-…`).
 *
 * T-92 (#470): renovados con la base visual común aprobada por NOVIT el 20/12/2026 (muestra
 * `docs/diseno/muestra-renovacion.html`): tamaño grande del botón, alerta con ícono y acción,
 * etiqueta de estado con punto, barra de avance con tonos y marca de meta, tarjeta con cabecera.
 */
import { useId } from 'react';
import { Icono, type NombreIcono } from '../iconos.js';
import { ControlClave } from './control-clave.js';
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

export function clases(...nombres: (string | false | null | undefined)[]): string {
  return nombres.filter(Boolean).join(' ');
}

// ── Botón ────────────────────────────────────────────────────────────────────

export type VarianteBoton = 'primario' | 'secundario' | 'peligro' | 'texto';
/** `normal`: 44 px. `grande`: 48 px en el celular y 50 px en formularios (acción principal). */
export type TamanoBoton = 'normal' | 'grande';

export interface OpcionesBoton {
  variante?: VarianteBoton;
  bloque?: boolean;
  tamano?: TamanoBoton;
}

/**
 * Clases del botón para usarlas en un enlace (`<Link className={clasesBoton(…)}>`), con el mismo
 * aspecto que `Boton` (T-92 #470).
 */
export function clasesBoton(
  { variante = 'primario', bloque = false, tamano = 'normal' }: OpcionesBoton = {},
  ...extra: (string | false | null | undefined)[]
): string {
  return clases(
    'fs-boton',
    `fs-boton--${variante}`,
    bloque && 'fs-boton--bloque',
    tamano === 'grande' && 'fs-boton--grande',
    ...extra,
  );
}

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  /** Ocupa todo el ancho disponible (útil en formularios del celular). */
  bloque?: boolean;
  tamano?: TamanoBoton;
  /** Mientras procesa: queda deshabilitado y lo anuncia a los lectores de pantalla. */
  cargando?: boolean;
}

export function Boton({
  variante = 'primario',
  bloque = false,
  tamano = 'normal',
  cargando = false,
  type = 'button',
  disabled,
  className,
  children,
  ...resto
}: BotonProps) {
  return (
    <button
      {...resto}
      type={type}
      disabled={disabled === true || cargando}
      aria-busy={cargando || undefined}
      className={clasesBoton({ variante, bloque, tamano }, className)}
    >
      {children}
    </button>
  );
}

// ── Campos de formulario ─────────────────────────────────────────────────────

interface CampoBase {
  etiqueta: string;
  /** `grande`: control de 50 px, como en Ingresar y la activación (T-92 #470). */
  tamano?: 'normal' | 'grande';
  /** Texto de ayuda bajo el campo. */
  ayuda?: string;
  /** Mensaje de error (RN-…): marca el campo como inválido y se anuncia. */
  error?: string | null;
}

function descripciones(id: string, ayuda?: string, error?: string | null): string | undefined {
  const ids = [ayuda ? `${id}-ayuda` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function PieCampo({ id, ayuda, error }: { id: string; ayuda?: string; error?: string | null }) {
  return (
    <>
      {ayuda ? (
        <p id={`${id}-ayuda`} className="fs-campo__ayuda">
          {ayuda}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="fs-campo__error">
          {error}
        </p>
      ) : null}
    </>
  );
}

export type CampoTextoProps = CampoBase &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
    type?: 'text' | 'email' | 'password' | 'tel' | 'search' | 'number' | 'url' | 'date';
  };

export function CampoTexto({
  etiqueta,
  tamano = 'normal',
  ayuda,
  error,
  id,
  required,
  className,
  type = 'text',
  ...resto
}: CampoTextoProps) {
  const generado = useId();
  const idCampo = id ?? generado;
  return (
    <div className={clases('fs-campo', tamano === 'grande' && 'fs-campo--grande', className)}>
      <label htmlFor={idCampo} className="fs-campo__etiqueta">
        {etiqueta}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {type === 'password' ? (
        <ControlClave
          {...resto}
          id={idCampo}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={descripciones(idCampo, ayuda, error)}
          className="fs-campo__control"
        />
      ) : (
        <input
          {...resto}
          id={idCampo}
          type={type}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={descripciones(idCampo, ayuda, error)}
          className="fs-campo__control"
        />
      )}
      <PieCampo id={idCampo} ayuda={ayuda} error={error} />
    </div>
  );
}

export interface OpcionSeleccion {
  valor: string;
  etiqueta: string;
}

export type CampoSeleccionProps = CampoBase &
  SelectHTMLAttributes<HTMLSelectElement> & {
    opciones: readonly OpcionSeleccion[];
    /** Primera opción vacía, p. ej. «Seleccionar». */
    marcador?: string;
  };

export function CampoSeleccion({
  etiqueta,
  tamano = 'normal',
  ayuda,
  error,
  opciones,
  marcador,
  id,
  required,
  className,
  ...resto
}: CampoSeleccionProps) {
  const generado = useId();
  const idCampo = id ?? generado;
  return (
    <div className={clases('fs-campo', tamano === 'grande' && 'fs-campo--grande', className)}>
      <label htmlFor={idCampo} className="fs-campo__etiqueta">
        {etiqueta}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <select
        {...resto}
        id={idCampo}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={descripciones(idCampo, ayuda, error)}
        className="fs-campo__control"
      >
        {marcador !== undefined ? <option value="">{marcador}</option> : null}
        {opciones.map((opcion) => (
          <option key={opcion.valor} value={opcion.valor}>
            {opcion.etiqueta}
          </option>
        ))}
      </select>
      <PieCampo id={idCampo} ayuda={ayuda} error={error} />
    </div>
  );
}

export type CasillaProps = Omit<CampoBase, 'etiqueta' | 'tamano'> &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { etiqueta: ReactNode };

export function Casilla({ etiqueta, ayuda, error, id, className, ...resto }: CasillaProps) {
  const generado = useId();
  const idCampo = id ?? generado;
  return (
    <div className={clases('fs-casilla', className)}>
      <input
        {...resto}
        id={idCampo}
        type="checkbox"
        aria-invalid={error ? true : undefined}
        aria-describedby={descripciones(idCampo, ayuda, error)}
        className="fs-casilla__control"
      />
      <label htmlFor={idCampo} className="fs-casilla__etiqueta">
        {etiqueta}
      </label>
      <PieCampo id={idCampo} ayuda={ayuda} error={error} />
    </div>
  );
}

// ── Mensajes y estados ───────────────────────────────────────────────────────

export type Tono = 'info' | 'exito' | 'advertencia' | 'error';

export interface AlertaProps extends HTMLAttributes<HTMLDivElement> {
  tono?: Tono;
  titulo?: string;
  /** Acción opcional a la derecha (abajo en 360 px), p. ej. «Recertificar» (T-92 #470). */
  accion?: ReactNode;
  /** Muestra el ícono del tono a la izquierda. */
  conIcono?: boolean;
}

const iconoDeTono: Record<Tono, NombreIcono> = {
  info: 'info',
  exito: 'exito',
  advertencia: 'alerta',
  error: 'error',
};

/** Los errores se anuncian de inmediato (`role="alert"`); el resto, con cortesía (`status`). */
export function Alerta({
  tono = 'info',
  titulo,
  accion,
  conIcono = true,
  className,
  children,
  ...resto
}: AlertaProps) {
  return (
    <div
      role={tono === 'error' ? 'alert' : 'status'}
      {...resto}
      className={clases('fs-alerta', `fs-alerta--${tono}`, className)}
    >
      {conIcono ? (
        <span className="fs-alerta__icono">
          <Icono nombre={iconoDeTono[tono]} tamano={20} />
        </span>
      ) : null}
      <div className="fs-alerta__cuerpo">
        {titulo ? <p className="fs-alerta__titulo">{titulo}</p> : null}
        <div>{children}</div>
      </div>
      {accion ? <div className="fs-alerta__accion">{accion}</div> : null}
    </div>
  );
}

export interface EtiquetaProps extends HTMLAttributes<HTMLSpanElement> {
  tono?: Tono | 'neutro';
}

/**
 * Etiqueta de estado («Vigente», «Por vencer», «Vencido»…) con un punto del color del tono (T-92
 * #470). El texto lleva el significado y es el que llega de la API (RN-CER-07): no se cambia.
 */
export function Etiqueta({ tono = 'neutro', className, children, ...resto }: EtiquetaProps) {
  return (
    <span {...resto} className={clases('fs-etiqueta', `fs-etiqueta--${tono}`, className)}>
      {children}
    </span>
  );
}

export interface BarraProgresoProps {
  /** Avance de 0 a 100. */
  valor: number;
  etiqueta: string;
  /** Muestra el porcentaje junto a la barra. */
  mostrarValor?: boolean;
  /**
   * Color de la barra (T-92 #470): `normal` (azul; verde al llegar a 100), `exito` o
   * `advertencia`. El estado se dice también con texto fuera de la barra.
   */
  tono?: 'normal' | 'exito' | 'advertencia';
  /** Marca de la meta sobre la pista, de 0 a 100 (p. ej. el 80 % de Activación). */
  meta?: number;
  /** Texto de la meta, que se lee junto al valor (p. ej. «Meta 80 %»). */
  etiquetaMeta?: string;
}

export function BarraProgreso({
  valor,
  etiqueta,
  mostrarValor = true,
  tono = 'normal',
  meta,
  etiquetaMeta,
}: BarraProgresoProps) {
  const acotado = Math.min(100, Math.max(0, Math.round(valor)));
  const metaAcotada = meta === undefined ? undefined : Math.min(100, Math.max(0, meta));
  const texto = etiquetaMeta ? `${acotado} % · ${etiquetaMeta}` : `${acotado} %`;
  return (
    <div className={clases('fs-progreso', tono !== 'normal' && `fs-progreso--${tono}`)}>
      <div
        role="progressbar"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={acotado}
        aria-valuetext={texto}
        className="fs-progreso__pista"
      >
        <div
          className={clases(
            'fs-progreso__barra',
            tono === 'normal' && acotado === 100 && 'fs-progreso__barra--completa',
          )}
          style={{ width: `${acotado}%` }}
        />
        {metaAcotada === undefined ? null : (
          <span className="fs-progreso__meta" style={{ left: `${metaAcotada}%` }} />
        )}
      </div>
      {mostrarValor ? (
        <span className="fs-progreso__valor" aria-hidden="true">
          {acotado} %
        </span>
      ) : null}
    </div>
  );
}

// ── Contenedores ─────────────────────────────────────────────────────────────

export interface TarjetaProps extends HTMLAttributes<HTMLElement> {
  titulo?: ReactNode;
  /** Nivel del encabezado del título, para respetar la jerarquía de la página. */
  nivelTitulo?: 2 | 3 | 4;
  /** Enlace o botón a la derecha del título, p. ej. «Ver reporte» (T-92 #470). */
  accion?: ReactNode;
  /** `panel`: más aire, para bloques del tablero; `velo`: fondo azul suave (T-92 #470). */
  variante?: 'normal' | 'panel' | 'velo';
}

export function Tarjeta({
  titulo,
  nivelTitulo = 2,
  accion,
  variante = 'normal',
  className,
  children,
  ...resto
}: TarjetaProps) {
  const Encabezado = `h${nivelTitulo}` as const;
  return (
    <section
      {...resto}
      className={clases(
        'fs-tarjeta',
        variante !== 'normal' && `fs-tarjeta--${variante}`,
        className,
      )}
    >
      {titulo && accion ? (
        <div className="fs-tarjeta__cabecera">
          <Encabezado className="fs-tarjeta__titulo">{titulo}</Encabezado>
          <div className="fs-tarjeta__accion">{accion}</div>
        </div>
      ) : titulo ? (
        <Encabezado className="fs-tarjeta__titulo">{titulo}</Encabezado>
      ) : null}
      {children}
    </section>
  );
}

/** Iniciales de un nombre: «Carlos Ramos» → «CR». */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const primera = partes[0]?.[0] ?? '';
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : '';
  return (primera + ultima).toLocaleUpperCase('es-PE');
}

/**
 * Círculo con la foto de perfil o, sin foto, con las iniciales (P-185 #464). Es decorativo: el
 * nombre siempre va como texto al lado, así que queda oculto a los lectores de pantalla.
 */
export function Avatar({
  nombre,
  foto,
  tamano,
  className,
}: {
  nombre: string;
  /** URL firmada de la foto; null o vacía muestra las iniciales. */
  foto?: string | null;
  /** Diámetro en px; por defecto 36 (CSS). */
  tamano?: number;
  className?: string;
}) {
  const estilo =
    tamano === undefined
      ? undefined
      : { width: tamano, height: tamano, fontSize: Math.round(tamano * 0.36) };
  const conFoto = foto !== undefined && foto !== null && foto !== '';
  return (
    <span
      className={clases('fs-avatar', conFoto ? 'fs-avatar--foto' : undefined, className)}
      style={estilo}
      aria-hidden="true"
    >
      {conFoto ? (
        <img className="fs-avatar__foto" src={foto} alt="" decoding="async" />
      ) : (
        iniciales(nombre)
      )}
    </span>
  );
}

/** Primer elemento de cada página: lleva al contenido principal saltando el menú. */
export function EnlaceSaltar({ destino = '#contenido' }: { destino?: string }) {
  return (
    <a className="fs-saltar" href={destino}>
      Saltar al contenido
    </a>
  );
}
