'use client';
/** Los trabajadores a cargo de quien registra: lo que falta primero (RN-PRA-04 y RN-PRA-05). */
import { Alerta, Boton, Cargando, Etiqueta, Silueta, Vacio } from '@novit/ui';
import { useEffect, useRef, useState } from 'react';
import { diaMes, diaMesLima, ESTADOS_PRACTICA } from '../../../lib/practicas';
import { ErrorApi } from '../usuarios/api';
import {
  type FichaPractica,
  type FiltroPracticas,
  leerPracticas,
  type ListaPracticas,
} from './api';
import { ListaDePasos } from './lista-de-pasos';
import estilos from './practicas.module.css';

const ESTADOS: readonly { valor: FiltroPracticas['estado']; texto: string }[] = [
  { valor: undefined, texto: 'Todas' },
  { valor: 'por_registrar', texto: 'Por demostrar' },
  { valor: 'demostradas', texto: 'Demostradas' },
];
/** Con menos personas no hace falta buscar ni filtrar. */
const PARA_FILTRAR = 6;

export function RegistrarPracticas({ deEmpresa }: { deEmpresa: boolean }) {
  const [filtro, setFiltro] = useState<FiltroPracticas>({});
  const [q, setQ] = useState('');
  const [lista, setLista] = useState<ListaPracticas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [abierta, setAbierta] = useState<FichaPractica | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const inicio = useRef<HTMLDivElement>(null);
  // Con la lista de pasos abierta, «Atrás» del celular vuelve a la lista y no sale de Prácticas.
  useEffect(() => {
    const atras = () => {
      setAbierta(null);
      setVuelta((n) => n + 1);
    };
    window.addEventListener('popstate', atras);
    return () => {
      window.removeEventListener('popstate', atras);
    };
  }, []);

  useEffect(() => {
    const vista = { vigente: true };
    leerPracticas(filtro).then(
      (r) => {
        if (!vista.vigente) return;
        setLista(r);
        setError(null);
      },
      (e: unknown) => {
        if (vista.vigente) setError(mensajeDe(e));
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, [filtro, vuelta]);

  function ir(f: FichaPractica | null) {
    if (f === null) {
      window.history.back();
      return;
    }
    window.history.pushState(null, '', window.location.href);
    setAbierta(f);
    inicio.current?.scrollIntoView();
  }

  async function verMas(actual: ListaPracticas) {
    setCargandoMas(true);
    try {
      const r = await leerPracticas({ ...filtro, page: actual.page + 1 });
      setLista({ ...r, datos: [...actual.datos, ...r.datos] });
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargandoMas(false);
    }
  }

  if (abierta !== null) {
    return (
      <div ref={inicio} className={estilos.columna}>
        <ListaDePasos
          key={`${abierta.usuario_id}|${abierta.curso.codigo}`}
          ficha={abierta}
          alVolver={() => {
            ir(null);
          }}
        />
      </div>
    );
  }
  if (lista === null) {
    return error !== null ? (
      <Alerta tono="error">{error}</Alerta>
    ) : (
      <Cargando texto="Cargando las prácticas…">
        <Silueta forma="tarjeta" alto={96} />
        <Silueta forma="tarjeta" alto={96} />
        <Silueta forma="tarjeta" alto={96} />
      </Cargando>
    );
  }
  const filtrando = Object.values(filtro).some((v) => v !== undefined && v !== '');
  if (lista.resumen.total === 0 && !filtrando) {
    return (
      <Vacio
        icono="practicas"
        texto={
          lista.activa
            ? 'Nadie tiene una práctica por demostrar todavía. Aparecerá aquí quien apruebe un curso con práctica.'
            : 'Las prácticas están desactivadas en tu empresa.'
        }
      />
    );
  }
  const curso = lista.cursos.length === 1 ? lista.cursos[0]?.titulo : undefined;
  const faltan = lista.resumen.pendientes + lista.resumen.por_reforzar;
  return (
    <div ref={inicio} className={estilos.columna}>
      <div>
        <h2 className={estilos.titulo}>
          {deEmpresa
            ? 'Trabajadores de tu empresa'
            : `${lista.sedes.length === 1 ? 'Tu sede' : 'Tus sedes'}: ${lista.sedes.join(', ')}`}
        </h2>
        <p role="status">
          {faltan} por demostrar{curso === undefined ? '' : ` en ${curso}`}
        </p>
      </div>
      {error === null ? null : <Alerta tono="error">{error}</Alerta>}
      {filtrando || lista.resumen.total >= PARA_FILTRAR ? (
        <form
          className={estilos.filtros}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setFiltro({ ...filtro, q: q.trim() });
          }}
        >
          <div className={estilos.grupo} role="group" aria-label="Estado">
            {ESTADOS.map((o) => (
              <button
                key={o.texto}
                type="button"
                aria-pressed={filtro.estado === o.valor}
                onClick={() => {
                  const { estado: _, ...resto } = filtro;
                  setFiltro(o.valor === undefined ? resto : { ...resto, estado: o.valor });
                }}
              >
                {o.texto}
              </button>
            ))}
          </div>
          {lista.cursos.length > 1 ? (
            <select
              className="fs-campo__control"
              aria-label="Curso"
              value={filtro.curso ?? ''}
              onChange={(e) => {
                setFiltro({ ...filtro, curso: e.target.value });
              }}
            >
              <option value="">Todos los cursos</option>
              {lista.cursos.map((c) => (
                <option key={c.codigo} value={c.codigo}>
                  {c.titulo}
                </option>
              ))}
            </select>
          ) : null}
          <span className={estilos.buscar}>
            <input
              className="fs-campo__control"
              type="search"
              placeholder="Buscar por nombre"
              aria-label="Buscar por nombre"
              maxLength={80}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                if (e.target.value === '') setFiltro({ ...filtro, q: '' });
              }}
            />
            <Boton type="submit" variante="secundario">
              Buscar
            </Boton>
          </span>
        </form>
      ) : null}
      {lista.datos.length === 0 ? (
        <Vacio icono="practicas" texto="Nadie coincide con lo que buscas." />
      ) : (
        <ul className={estilos.personas} aria-label="Trabajadores">
          {lista.datos.map((f) => (
            <li key={`${f.usuario_id}|${f.curso.codigo}`}>
              <button
                type="button"
                disabled={f.no_registra !== null}
                onClick={() => {
                  ir(f);
                }}
              >
                <span>
                  <strong>{f.nombre}</strong>
                  {[f.puesto, deEmpresa || lista.sedes.length > 1 ? f.sede : null]
                    .filter(Boolean)
                    .map((t) => (
                      <small key={t}>{t}</small>
                    ))}
                  {curso === undefined ? <small>{f.curso.titulo}</small> : null}
                  <small>{f.no_registra ?? cuando(f)}</small>
                </span>
                <Estado f={f} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {lista.datos.length < lista.total ? (
        <Boton variante="secundario" cargando={cargandoMas} onClick={() => void verMas(lista)}>
          Ver más ({lista.total - lista.datos.length})
        </Boton>
      ) : null}
    </div>
  );
}

const mensajeDe = (e: unknown) =>
  e instanceof ErrorApi ? e.message : 'No pudimos cargar las prácticas.';

function cuando(f: FichaPractica): string {
  if (f.estado === 'demostrada') {
    return `Demostrada el ${f.registrada_en === null ? '' : diaMesLima(f.registrada_en)}`;
  }
  const dia = f.hasta === null ? '' : diaMes(f.hasta);
  if (f.estado === 'por_reforzar') return `Repetir el ${dia}`;
  return f.fuera_de_plazo ? `Venció el ${dia}` : `Vence el ${dia}`;
}

function Estado({ f }: { f: FichaPractica }) {
  const { etiqueta, tono } = ESTADOS_PRACTICA[f.estado];
  return (
    <span className={estilos.estado}>
      <Etiqueta tono={tono}>{etiqueta}</Etiqueta>
      {f.fuera_de_plazo ? <Etiqueta tono="error">Fuera de plazo</Etiqueta> : null}
    </span>
  );
}
