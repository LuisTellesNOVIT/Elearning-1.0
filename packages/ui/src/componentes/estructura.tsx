/**
 * Piezas comunes de la renovación visual (T-92 #470, aprobada por NOVIT el 20/12/2026 sobre la muestra
 * `docs/diseno/muestra-renovacion.html`). Las usan T-93, T-94 y T-95 en sus pantallas (fichas de
 * #471, #472 y #473). No usan estado: sirven en componentes de servidor y de cliente.
 *
 * Ninguna trae textos propios salvo los accesibles por defecto («Cargando…», «Anterior»,
 * «Siguiente»): cada pantalla pasa los suyos, que fijan los e2e y las decisiones de NOVIT.
 */
import type { CSSProperties, HTMLAttributes, ReactNode, TableHTMLAttributes } from 'react';
import { Icono, type NombreIcono } from '../iconos.js';
import { clases, type Tono } from './basicos.js';
import type { ComponenteEnlace, PropsEnlace } from './marco-portal.js';

function EnlaceNativo({ children, ...resto }: PropsEnlace) {
  return <a {...resto}>{children}</a>;
}

// ── 1. Silueta de carga ──────────────────────────────────────────────────────

export interface SiluetaProps {
  /** `linea`: texto; `bloque`: imagen o gráfico; `circulo`: avatar o anillo; `tarjeta`: tarjeta. */
  forma?: 'linea' | 'bloque' | 'circulo' | 'tarjeta';
  /** Ancho CSS, p. ej. «70%» o 120 (px). */
  ancho?: number | string;
  /** Alto CSS. Por defecto, el de la forma. */
  alto?: number | string;
  /** Cuántas líneas repetir (solo `linea`); la última es más corta. */
  lineas?: number;
  className?: string;
}

/**
 * Silueta animada (decorativa, oculta a los lectores de pantalla). Va siempre dentro de `Cargando`,
 * que lleva el `role="status"` y el texto «Cargando…». Respeta `prefers-reduced-motion`.
 */
export function Silueta({ forma = 'linea', ancho, alto, lineas = 1, className }: SiluetaProps) {
  const estilo: CSSProperties = {};
  if (ancho !== undefined) estilo.width = ancho;
  if (alto !== undefined) estilo.height = alto;
  if (forma === 'linea' && lineas > 1) {
    return (
      <span className={clases('fs-silueta-grupo', className)} aria-hidden="true">
        {Array.from({ length: lineas }, (_, i) => (
          <span
            key={i}
            className="fs-silueta fs-silueta--linea"
            style={i === lineas - 1 ? { ...estilo, width: '60%' } : estilo}
          />
        ))}
      </span>
    );
  }
  return (
    <span
      className={clases('fs-silueta', `fs-silueta--${forma}`, className)}
      style={estilo}
      aria-hidden="true"
    />
  );
}

export interface CargandoProps {
  /** Texto para el lector de pantalla; los e2e lo buscan tal cual (p. ej. «Cargando certificados…»). */
  texto?: string;
  /** Siluetas que dibujan la forma de lo que va a llegar. Sin ellas, tres líneas. */
  children?: ReactNode;
  className?: string;
}

/**
 * Espera de una carga (T-92 #470): `role="status"` y `aria-busy="true"` con el texto «Cargando…»
 * oculto a la vista y las siluetas a la vista. Se muestra solo mientras carga: si la carga falla, la
 * pantalla lo quita y no queda ningún `aria-busy` (#343, `carga-con-error.spec`).
 */
export function Cargando({ texto = 'Cargando…', children, className }: CargandoProps) {
  return (
    <div role="status" aria-busy="true" className={clases('fs-cargando', className)}>
      <span className="fs-solo-lector">{texto}</span>
      {children ?? <Silueta lineas={3} />}
    </div>
  );
}

// ── 2. Cabecera de bloque ────────────────────────────────────────────────────

export interface CabeceraBloqueProps {
  titulo: string;
  nivel?: 2 | 3 | 4;
  /** Enlace «Ver…» a la derecha. */
  accion?: ReactNode;
  id?: string;
  className?: string;
}

/** Título de un bloque con el enlace «Ver…» a la derecha (Inicio, Tablero). */
export function CabeceraBloque({ titulo, nivel = 2, accion, id, className }: CabeceraBloqueProps) {
  const Encabezado = `h${nivel}` as const;
  return (
    <div className={clases('fs-bloque-cabecera', className)}>
      <Encabezado id={id} className="fs-bloque-cabecera__titulo">
        {titulo}
      </Encabezado>
      {accion ? <div className="fs-bloque-cabecera__accion">{accion}</div> : null}
    </div>
  );
}

// ── 6. Vacío ─────────────────────────────────────────────────────────────────

export interface VacioProps {
  /** El texto actual de la pantalla, sin cambios. */
  texto: ReactNode;
  /** Detalle opcional bajo el texto, p. ej. «Prueba con otra palabra o quita filtros.». */
  detalle?: ReactNode;
  icono?: NombreIcono;
  /** Botón o enlace opcional, p. ej. «Ver catálogo». */
  accion?: ReactNode;
  className?: string;
}

export function Vacio({ texto, detalle, icono = 'vacio', accion, className }: VacioProps) {
  return (
    <div className={clases('fs-vacio', className)}>
      <span className="fs-vacio__icono">
        <Icono nombre={icono} tamano={28} />
      </span>
      <p className="fs-vacio__texto">{texto}</p>
      {detalle ? <p className="fs-vacio__detalle">{detalle}</p> : null}
      {accion ? <div className="fs-vacio__accion">{accion}</div> : null}
    </div>
  );
}

// ── 7. Plantilla de página ───────────────────────────────────────────────────

export interface Miga {
  etiqueta: string;
  /** Sin ruta: es la página actual. */
  ruta?: string;
}

export interface PlantillaPaginaProps {
  titulo: string;
  /**
   * Nivel del título. El marco ya pone el h1 en la barra superior, así que por defecto es 2; una
   * pantalla que oculte ese h1 puede usar 1.
   */
  nivelTitulo?: 1 | 2;
  descripcion?: ReactNode;
  migas?: readonly Miga[];
  /** Acciones a la derecha; en 360 px bajan bajo el título. */
  acciones?: ReactNode;
  Enlace?: ComponenteEnlace;
  children: ReactNode;
  className?: string;
}

/** Plantilla de las pantallas del admin y de la consola: migas, título, descripción y acciones. */
export function PlantillaPagina({
  titulo,
  nivelTitulo = 2,
  descripcion,
  migas,
  acciones,
  Enlace = EnlaceNativo,
  children,
  className,
}: PlantillaPaginaProps) {
  const Titulo = `h${nivelTitulo}` as const;
  return (
    <div className={clases('fs-pagina', className)}>
      <div className="fs-pagina__cabecera">
        <div className="fs-pagina__textos">
          {migas && migas.length > 0 ? (
            <nav aria-label="Migas de pan" className="fs-migas">
              <ol className="fs-migas__lista">
                {migas.map((miga) => (
                  <li key={`${miga.etiqueta}-${miga.ruta ?? ''}`}>
                    {miga.ruta ? (
                      <Enlace href={miga.ruta}>{miga.etiqueta}</Enlace>
                    ) : (
                      <span aria-current="page">{miga.etiqueta}</span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
          <Titulo className="fs-pagina__titulo">{titulo}</Titulo>
          {descripcion ? <p className="fs-pagina__descripcion">{descripcion}</p> : null}
        </div>
        {acciones ? <div className="fs-pagina__acciones">{acciones}</div> : null}
      </div>
      <div className="fs-pagina__contenido">{children}</div>
    </div>
  );
}

// ── 9. Indicador (KPI) y anillo ──────────────────────────────────────────────

export interface AnilloProps {
  /** Porcentaje de 0 a 100. */
  valor: number;
  /** Nombre accesible, p. ej. «Cumplimiento». */
  etiqueta: string;
  /** Lo que se ve en el centro; por defecto «NN %». */
  centro?: ReactNode;
  /** Diámetro en px (por defecto 92). */
  tamano?: number;
  /** `claro`: sobre fondo blanco; `oscuro`: sobre el indicador destacado. */
  tema?: 'claro' | 'oscuro';
}

/** Anillo de avance con CSS (`conic-gradient`), sin bibliotecas de gráficos (P-173). */
export function Anillo({ valor, etiqueta, centro, tamano = 92, tema = 'claro' }: AnilloProps) {
  const acotado = Math.min(100, Math.max(0, Math.round(valor)));
  return (
    <div
      role="img"
      aria-label={`${etiqueta}: ${acotado} %`}
      className={clases('fs-anillo', `fs-anillo--${tema}`)}
      style={{ '--fs-anillo-valor': `${acotado}%`, width: tamano, height: tamano } as CSSProperties}
    >
      <span className="fs-anillo__centro" aria-hidden="true">
        {centro ?? `${acotado} %`}
      </span>
    </div>
  );
}

export interface IndicadorProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  etiqueta: ReactNode;
  valor: ReactNode;
  /** Texto bajo la cifra, p. ej. «de 62 activos». */
  pie?: ReactNode;
  icono?: NombreIcono;
  tono?: Tono | 'neutro';
  /** Variante destacada (azul) con anillo, para el cumplimiento del Tablero o el nivel de Logros. */
  anillo?: AnilloProps;
  /** Contenido extra al pie (p. ej. una barra). */
  extra?: ReactNode;
}

export function Indicador({
  etiqueta,
  valor,
  pie,
  icono,
  tono = 'info',
  anillo,
  extra,
  className,
  ...resto
}: IndicadorProps) {
  return (
    <article
      {...resto}
      className={clases('fs-indicador', anillo && 'fs-indicador--destacado', className)}
    >
      {anillo ? <Anillo tema="oscuro" {...anillo} /> : null}
      <div className="fs-indicador__cuerpo">
        <p className="fs-indicador__etiqueta">
          {icono ? (
            <span className={clases('fs-indicador__icono', `fs-indicador__icono--${tono}`)}>
              <Icono nombre={icono} tamano={18} />
            </span>
          ) : null}
          {etiqueta}
        </p>
        <p className="fs-indicador__valor">{valor}</p>
        {pie ? <p className="fs-indicador__pie">{pie}</p> : null}
        {extra}
      </div>
    </article>
  );
}

/**
 * Cuadrícula de indicadores: 4 en escritorio y 2 × 2 en 360 px. Con `destacado`, el primero (el del
 * anillo) es más ancho en escritorio y ocupa la fila entera en el celular.
 */
export function CuadriculaIndicadores({
  destacado = false,
  className,
  children,
  ...resto
}: HTMLAttributes<HTMLDivElement> & { destacado?: boolean }) {
  return (
    <div
      {...resto}
      className={clases('fs-indicadores', destacado && 'fs-indicadores--destacado', className)}
    >
      {children}
    </div>
  );
}

// ── 5. Tabla adaptable ───────────────────────────────────────────────────────

export interface TablaAdaptableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Título accesible de la tabla (`<caption>`); se puede ocultar a la vista. */
  titulo?: string;
  ocultarTitulo?: boolean;
}

/**
 * Tabla que en menos de 768 px pasa a tarjetas: cada celda muestra «etiqueta: valor» con su
 * `data-columna` o `data-etiqueta` (esos atributos no cambian de nombre). Las cifras van con
 * `tabular-nums`. En escritorio, si no cabe, se desplaza de lado dentro de su contenedor.
 */
export function TablaAdaptable({
  titulo,
  ocultarTitulo = false,
  className,
  children,
  ...resto
}: TablaAdaptableProps) {
  return (
    <div className="fs-tabla-contenedor">
      <table {...resto} className={clases('fs-tabla', className)}>
        {titulo ? (
          <caption className={ocultarTitulo ? 'fs-solo-lector' : 'fs-tabla__titulo'}>
            {titulo}
          </caption>
        ) : null}
        {children}
      </table>
    </div>
  );
}

// ── 13. Barra de filtros ─────────────────────────────────────────────────────

/** Buscador, selectores y casillas en una fila que baja de línea en 360 px. */
export function BarraFiltros({ className, children, ...resto }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...resto} className={clases('fs-filtros', className)}>
      {children}
    </div>
  );
}

// ── 10. Navegación en píldoras (subpáginas) ──────────────────────────────────

export interface Pildora {
  etiqueta: string;
  ruta: string;
  /** Contador opcional: «Todos · 5». */
  contador?: number;
}

export interface NavegacionPildorasProps {
  /** Nombre accesible de la navegación. */
  etiqueta: string;
  opciones: readonly Pildora[];
  rutaActual: string;
  Enlace?: ComponenteEnlace;
}

/**
 * Navegación por enlaces en forma de píldora para las subpáginas (p. ej. las del cliente en la
 * consola). Para contenido en la misma página se usa `Pestanas` con `variante="pildora"`.
 */
export function NavegacionPildoras({
  etiqueta,
  opciones,
  rutaActual,
  Enlace = EnlaceNativo,
}: NavegacionPildorasProps) {
  return (
    <nav aria-label={etiqueta} className="fs-pildoras">
      <ul className="fs-pildoras__lista">
        {opciones.map((opcion) => (
          <li key={opcion.ruta}>
            <Enlace
              href={opcion.ruta}
              className="fs-pildora"
              aria-current={opcion.ruta === rutaActual ? 'page' : undefined}
            >
              {opcion.contador === undefined
                ? opcion.etiqueta
                : `${opcion.etiqueta} · ${opcion.contador}`}
            </Enlace>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ── 15. Paginación ───────────────────────────────────────────────────────────

export interface PaginacionProps {
  /** Texto de la posición, p. ej. «Página 2 de 5» o «21–40 de 87». */
  texto: ReactNode;
  alAnterior?: () => void;
  alSiguiente?: () => void;
  hayAnterior: boolean;
  haySiguiente: boolean;
  etiquetaAnterior?: string;
  etiquetaSiguiente?: string;
  /** Nombre accesible del grupo. */
  etiqueta?: string;
}

export function Paginacion({
  texto,
  alAnterior,
  alSiguiente,
  hayAnterior,
  haySiguiente,
  etiquetaAnterior = 'Anterior',
  etiquetaSiguiente = 'Siguiente',
  etiqueta = 'Paginación',
}: PaginacionProps) {
  return (
    <nav aria-label={etiqueta} className="fs-paginacion">
      <button
        type="button"
        className="fs-boton fs-boton--secundario"
        disabled={!hayAnterior}
        onClick={alAnterior}
      >
        <Icono nombre="izquierda" />
        {etiquetaAnterior}
      </button>
      <span className="fs-paginacion__texto">{texto}</span>
      <button
        type="button"
        className="fs-boton fs-boton--secundario"
        disabled={!haySiguiente}
        onClick={alSiguiente}
      >
        {etiquetaSiguiente}
        <Icono nombre="derecha" />
      </button>
    </nav>
  );
}

export interface VerMasProps {
  /** Texto del botón, p. ej. «Ver más publicaciones». Se le agrega «(N de M)». */
  texto: string;
  mostrados: number;
  total: number;
  alPulsar: () => void;
  cargando?: boolean;
}

/** «Ver más… (N de M)»: no se muestra si ya están todos. */
export function VerMas({ texto, mostrados, total, alPulsar, cargando = false }: VerMasProps) {
  if (mostrados >= total) return null;
  return (
    <div className="fs-ver-mas">
      <button
        type="button"
        className="fs-boton fs-boton--secundario"
        disabled={cargando}
        aria-busy={cargando || undefined}
        onClick={alPulsar}
      >
        {`${texto} (${mostrados} de ${total})`}
      </button>
    </div>
  );
}

// ── 16. Cabecera de detalle ──────────────────────────────────────────────────

export interface CabeceraDetalleProps {
  titulo: string;
  nivelTitulo?: 1 | 2;
  /** Enlace para volver, p. ej. `{ ruta: '/admin/cursos', etiqueta: 'Cursos' }`. */
  volver?: { ruta: string; etiqueta: string };
  /** Etiqueta de estado junto al título. */
  estado?: ReactNode;
  /** Texto bajo el título (metadatos). */
  detalle?: ReactNode;
  acciones?: ReactNode;
  Enlace?: ComponenteEnlace;
}

/** Cabecera del editor de curso, del cliente, del lead o de la comunidad. */
export function CabeceraDetalle({
  titulo,
  nivelTitulo = 2,
  volver,
  estado,
  detalle,
  acciones,
  Enlace = EnlaceNativo,
}: CabeceraDetalleProps) {
  const Titulo = `h${nivelTitulo}` as const;
  return (
    <div className="fs-detalle">
      {volver ? (
        <Enlace href={volver.ruta} className="fs-detalle__volver">
          <Icono nombre="atras" tamano={16} />
          <span>{volver.etiqueta}</span>
        </Enlace>
      ) : null}
      <div className="fs-detalle__fila">
        <div className="fs-detalle__textos">
          <div className="fs-detalle__titulo-fila">
            <Titulo className="fs-detalle__titulo">{titulo}</Titulo>
            {estado}
          </div>
          {detalle ? <p className="fs-detalle__detalle">{detalle}</p> : null}
        </div>
        {acciones ? <div className="fs-detalle__acciones">{acciones}</div> : null}
      </div>
    </div>
  );
}
