/**
 * Detalle de cada cifra del Tablero (T-169 #617): una ventana con el desglose por empresa en el
 * consolidado, o por sede en una empresa. Cada empresa lleva a su Tablero en la consola. Usa los
 * datos que ya trae GET /tablero.
 */
import Link from 'next/link';
import { type EmpresaTablero, numero, porcentaje, type SedeTablero, type Tablero } from './api';
import { useTexto } from '../../../../components/marca';
import estilos from './tablero.module.css';

export type Cifra = 'usuarios' | 'ingresos' | 'por_activar' | 'al_dia' | 'vencidos' | 'por_vencer';

export const TITULOS: Record<Cifra, string> = {
  usuarios: 'Usuarios activos',
  ingresos: 'Usuarios que entraron',
  por_activar: 'Usuarios por activar su cuenta',
  al_dia: 'Trabajadores al día',
  vencidos: 'Cursos vencidos',
  por_vencer: 'Certificados por vencer',
};

/** Porcentaje entero, o null sin total. */
export const parte = (n: number, total: number): number | null =>
  total === 0 ? null : Math.round((n / total) * 100);

/** Cubre toda la tarjeta: la cifra se abre con el mouse, el dedo o el teclado. */
export function VerDetalle({ de, alVer }: { de: string; alVer: () => void }) {
  return (
    <button
      type="button"
      className={estilos.verDetalle}
      aria-haspopup="dialog"
      aria-label={`Ver el detalle de ${de}`}
      onClick={alVer}
    />
  );
}

interface Fila {
  id: string;
  nombre: string;
  href?: string;
  valor: string;
}

export function DetalleCifra({ cifra, tablero: t }: { cifra: Cifra; tablero: Tablero }) {
  const tx = useTexto();
  const u = t.usuarios;
  const resumen: Fila[] =
    cifra === 'usuarios'
      ? [
          { id: 'cuenta', nombre: 'Con la cuenta activada', valor: numero(u.con_cuenta) },
          { id: 'activar', nombre: 'Por activar su cuenta', valor: numero(u.por_activar) },
          { id: 'bloqueados', nombre: 'Bloqueados', valor: numero(u.bloqueados) },
        ]
      : cifra === 'ingresos'
        ? [
            { id: '7', nombre: 'En los últimos 7 días', valor: numero(u.ingreso_7d) },
            { id: '30', nombre: 'En los últimos 30 días', valor: numero(u.ingreso_30d) },
            {
              id: 'no',
              nombre: 'Sin entrar en 30 días',
              valor: numero(u.activos - u.ingreso_30d),
            },
          ]
        : [];

  const cumple = (x: EmpresaTablero | SedeTablero): number =>
    cifra === 'al_dia'
      ? x.trabajadores.al_dia
      : cifra === 'vencidos'
        ? x.vencimientos.vencidos
        : x.vencimientos.por_vencer;
  const texto = (x: EmpresaTablero | SedeTablero): string =>
    cifra === 'al_dia'
      ? `${numero(cumple(x))} de ${numero(x.trabajadores.trabajadores)}`
      : numero(cumple(x));
  const deUsuarios = (e: EmpresaTablero): string =>
    cifra === 'usuarios'
      ? numero(e.usuarios.activos)
      : cifra === 'ingresos'
        ? `${numero(e.usuarios.ingreso_30d)} de ${numero(e.usuarios.activos)} (${porcentaje(parte(e.usuarios.ingreso_30d, e.usuarios.activos))})`
        : numero(e.usuarios.por_activar);

  const esDeUsuarios = cifra === 'usuarios' || cifra === 'ingresos' || cifra === 'por_activar';
  const consolidado = t.por_empresa.length > 0;
  const filas: Fila[] = consolidado
    ? t.por_empresa.map((e) => ({
        id: e.empresa_id,
        nombre: e.razon_social,
        href: `/consola/clientes/${encodeURIComponent(e.empresa_id)}/tablero`,
        valor: esDeUsuarios ? deUsuarios(e) : texto(e),
      }))
    : esDeUsuarios
      ? []
      : t.por_sede.map((s) => ({
          id: s.sede_id ?? 'sin-sede',
          nombre: s.nombre,
          valor: texto(s),
        }));

  return (
    <div className={estilos.detalle}>
      {resumen.length > 0 ? <Filas filas={resumen} /> : null}
      {filas.length > 0 ? (
        <>
          <h3 className={estilos.detalleTitulo}>{tx(consolidado ? 'Por empresa' : 'Por sede')}</h3>
          <Filas filas={filas} />
        </>
      ) : resumen.length === 0 ? (
        <p className={estilos.vacio}>
          {cifra === 'por_activar'
            ? `${numero(u.por_activar)} de ${numero(u.activos)} usuarios activos aún no crean su PIN o contraseña.`
            : 'Sin cursos obligatorios asignados.'}
        </p>
      ) : null}
    </div>
  );
}

function Filas({ filas }: { filas: Fila[] }) {
  return (
    <ul className={estilos.detalleLista}>
      {filas.map((f) => (
        <li key={f.id}>
          {f.href === undefined ? <span>{f.nombre}</span> : <Link href={f.href}>{f.nombre}</Link>}
          <strong>{f.valor}</strong>
        </li>
      ))}
    </ul>
  );
}
