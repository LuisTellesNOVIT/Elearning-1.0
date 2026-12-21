/**
 * Componentes base con la marca FeSeguros (T-09, #56). No usan estado: sirven en componentes
 * de servidor y de cliente. Los estilos están en `estilos.css` (clases `fs-…`).
 */
import { useId } from 'react';
import { ControlClave } from './control-clave.js';
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

function clases(...nombres: (string | false | null | undefined)[]): string {
  return nombres.filter(Boolean).join(' ');
}

// ── Botón ────────────────────────────────────────────────────────────────────

export type VarianteBoton = 'primario' | 'secundario' | 'peligro' | 'texto';

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  /** Ocupa todo el ancho disponible (útil en formularios del celular). */
  bloque?: boolean;
  /** Mientras procesa: queda deshabilitado y lo anuncia a los lectores de pantalla. */
  cargando?: boolean;
}

export function Boton({
  variante = 'primario',
  bloque = false,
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
      className={clases(
        'fs-boton',
        `fs-boton--${variante}`,
        bloque && 'fs-boton--bloque',
        className,
      )}
    >
      {children}
    </button>
  );
}

// ── Campos de formulario ─────────────────────────────────────────────────────

interface CampoBase {
  etiqueta: string;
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
    <div className={clases('fs-campo', className)}>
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
    <div className={clases('fs-campo', className)}>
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

export type CasillaProps = Omit<CampoBase, 'etiqueta'> &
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
}

/** Los errores se anuncian de inmediato (`role="alert"`); el resto, con cortesía (`status`). */
export function Alerta({ tono = 'info', titulo, className, children, ...resto }: AlertaProps) {
  return (
    <div
      role={tono === 'error' ? 'alert' : 'status'}
      {...resto}
      className={clases('fs-alerta', `fs-alerta--${tono}`, className)}
    >
      {titulo ? <p className="fs-alerta__titulo">{titulo}</p> : null}
      <div>{children}</div>
    </div>
  );
}

export interface EtiquetaProps extends HTMLAttributes<HTMLSpanElement> {
  tono?: Tono | 'neutro';
}

/** Etiqueta de estado («Vigente», «Por vencer», «Vencido»…). El texto lleva el significado. */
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
}

export function BarraProgreso({ valor, etiqueta, mostrarValor = true }: BarraProgresoProps) {
  const acotado = Math.min(100, Math.max(0, Math.round(valor)));
  return (
    <div className="fs-progreso">
      <div
        role="progressbar"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={acotado}
        aria-valuetext={`${acotado} %`}
        className="fs-progreso__pista"
      >
        <div
          className={clases(
            'fs-progreso__barra',
            acotado === 100 && 'fs-progreso__barra--completa',
          )}
          style={{ width: `${acotado}%` }}
        />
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
  titulo?: string;
  /** Nivel del encabezado del título, para respetar la jerarquía de la página. */
  nivelTitulo?: 2 | 3 | 4;
}

export function Tarjeta({ titulo, nivelTitulo = 2, className, children, ...resto }: TarjetaProps) {
  const Encabezado = `h${nivelTitulo}` as const;
  return (
    <section {...resto} className={clases('fs-tarjeta', className)}>
      {titulo ? <Encabezado className="fs-tarjeta__titulo">{titulo}</Encabezado> : null}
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
