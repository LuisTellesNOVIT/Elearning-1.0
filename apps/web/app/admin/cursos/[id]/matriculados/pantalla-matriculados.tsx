'use client';
/**
 * Portal de administración › Cursos › Matriculados (HU-T06, #66). Propuesta conservadora de P-82
 * (#160): una lista de las matrículas del curso con dos acciones, cada una con su motivo, que
 * quedan en la auditoría: «Habilitar intento extra» para un trabajador desaprobado (RN-EVA-05,
 * CP-EVA-06) y «Anular intento» para un intento en curso (RN-EVA-10, CP-EVA-14). En un curso
 * publicado, «Matricular trabajadores» (POST /matriculas, T-26 #233).
 */
import { MOTIVO_MAXIMO, validarMotivo } from '@novit/reglas';
import { Alerta, Boton, Cargando, Etiqueta, Icono, Silueta, Vacio } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { PortalConSesion } from '../../../../../components/portal-con-sesion';
import {
  anularIntento,
  ErrorApi,
  habilitarIntentoExtra,
  type ListaMatriculados,
  listarMatriculados,
  type Matriculado,
  type ResultadoMatricula,
} from './api';
import { MatricularTrabajadores, textoResultado } from './matricular-trabajadores';
import { AvisoPrivacidad } from '../../../comun/aviso-privacidad';
import estilos from './matriculados.module.css';
import tabla from '../../../comun/tabla.module.css';
import { useTexto } from '../../../../../components/marca';

export function PantallaMatriculados({
  cursoId,
  busquedaInicial = '',
}: {
  cursoId: string;
  busquedaInicial?: string;
}) {
  return (
    <PortalConSesion portal="admin" titulo="Matriculados">
      {() => <ContenidoMatriculados cursoId={cursoId} busquedaInicial={busquedaInicial} />}
    </PortalConSesion>
  );
}

type Accion = { tipo: 'extra' | 'anular'; matricula: Matriculado };

const TONO: Record<string, 'exito' | 'advertencia' | 'error' | 'info' | 'neutro'> = {
  aprobado: 'exito',
  desaprobado: 'error',
  vencido: 'error',
  por_vencer: 'advertencia',
  en_curso: 'info',
  no_iniciado: 'neutro',
};

const nota = (n: number | null) => (n === null ? '—' : n.toFixed(1));

function ContenidoMatriculados({
  cursoId,
  busquedaInicial,
}: {
  cursoId: string;
  busquedaInicial: string;
}) {
  const tx = useTexto();
  const [lista, setLista] = useState<ListaMatriculados | null>(null);
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  const [pagina, setPagina] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [matriculando, setMatriculando] = useState(false);
  const [omitidas, setOmitidas] = useState<ResultadoMatricula['omitidas']>([]);

  const cargar = useCallback(
    async (q: string, page: number) => {
      try {
        setLista(await listarMatriculados(cursoId, q, page));
        setError(null);
      } catch (e) {
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los matriculados.');
      }
    },
    [cursoId],
  );

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(busqueda, pagina), 250);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar, busqueda, pagina]);

  const paginas = lista ? Math.max(1, Math.ceil(lista.total / lista.por_pagina)) : 1;

  return (
    <div className={estilos.pantalla}>
      <p>
        <Link href={`/admin/cursos/${cursoId}`} className="fs-detalle__volver">
          <Icono nombre="atras" tamano={16} />
          Volver al curso
        </Link>
      </p>
      <div className={estilos.encabezado}>
        <div>
          <h2 className={estilos.titulo}>Matriculados{lista ? `: ${lista.curso.titulo}` : ''}</h2>
          <p className={estilos.ayuda}>
            Habilita un intento extra a quien agotó sus intentos o anula un intento en curso. Cada
            acción pide un motivo y queda registrada.
          </p>
        </div>
        {lista?.curso.estado === 'publicado' ? (
          <Boton
            onClick={() => {
              setExito(null);
              setOmitidas([]);
              setMatriculando(true);
            }}
          >
            {tx('Matricular trabajadores')}
          </Boton>
        ) : null}
      </div>
      <div className={estilos.busqueda}>
        <label htmlFor="buscar-matriculado" className="fs-campo__etiqueta">
          Buscar por nombre o DNI
        </label>
        <input
          id="buscar-matriculado"
          type="search"
          className="fs-campo__control"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value);
            setPagina(1);
          }}
        />
      </div>
      {exito ? <Alerta tono="exito">{exito}</Alerta> : null}
      {omitidas.length > 0 ? (
        <Alerta
          tono="advertencia"
          titulo={
            omitidas.length === 1
              ? tx('Se omitió a 1 trabajador:')
              : tx(`Se omitió a ${omitidas.length} trabajadores:`)
          }
        >
          <ul className={estilos.omitidas}>
            {omitidas.map((o) => (
              <li key={o.usuario_id}>
                {o.nombre}: {o.motivo}
              </li>
            ))}
          </ul>
        </Alerta>
      ) : null}
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <AvisoPrivacidad cursoId={cursoId} />
      {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
      {!lista && !error ? (
        <Cargando texto="Cargando matriculados…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : !lista ? null : lista.datos.length === 0 ? (
        <Vacio texto="No hay matriculados que coincidan." icono="perfil" />
      ) : (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className="fs-tabla">
            <caption className={estilos.oculto}>Matriculados del curso ({lista.total})</caption>
            <thead>
              <tr>
                <th scope="col">{tx('Trabajador')}</th>
                <th scope="col">Estado</th>
                <th scope="col">Avance</th>
                <th scope="col">Nota</th>
                <th scope="col">Intentos</th>
                <th scope="col">
                  <span className={estilos.oculto}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.datos.map((m) => (
                <tr key={m.id}>
                  <td data-etiqueta={tx('Trabajador')}>
                    <span className={estilos.persona}>
                      <strong>{m.usuario.nombre}</strong>
                      <span className={estilos.secundario}>
                        DNI {m.usuario.nro_documento}
                        {m.usuario.sede ? ` · ${m.usuario.sede}` : ''}
                      </span>
                    </span>
                  </td>
                  <td data-etiqueta="Estado">
                    <Etiqueta tono={TONO[m.estado_visible.codigo] ?? 'neutro'}>
                      {m.estado_visible.etiqueta}
                    </Etiqueta>
                  </td>
                  <td data-etiqueta="Avance">{m.avance_pct}%</td>
                  <td data-etiqueta="Nota">{nota(m.nota_final)}</td>
                  <td data-etiqueta="Intentos">
                    {m.intentos_usados}
                    {m.intento_en_curso ? (
                      <span className={estilos.secundario}>
                        Intento {m.intento_en_curso.nro} en curso
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <div className={estilos.acciones}>
                      {m.admite_intento_extra ? (
                        <Boton
                          variante="secundario"
                          aria-label={`Habilitar intento extra a ${m.usuario.nombre}`}
                          onClick={() => {
                            setExito(null);
                            setAccion({ tipo: 'extra', matricula: m });
                          }}
                        >
                          Habilitar intento extra
                        </Boton>
                      ) : null}
                      {m.intento_en_curso ? (
                        <Boton
                          variante="peligro"
                          aria-label={`Anular intento en curso de ${m.usuario.nombre}`}
                          onClick={() => {
                            setExito(null);
                            setAccion({ tipo: 'anular', matricula: m });
                          }}
                        >
                          Anular intento
                        </Boton>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista && paginas > 1 ? (
        <nav className={estilos.paginacion} aria-label="Páginas de matriculados">
          <Boton
            variante="secundario"
            disabled={pagina <= 1}
            onClick={() => {
              setPagina((p) => p - 1);
            }}
          >
            Anterior
          </Boton>
          <span>
            Página {pagina} de {paginas}
          </span>
          <Boton
            variante="secundario"
            disabled={pagina >= paginas}
            onClick={() => {
              setPagina((p) => p + 1);
            }}
          >
            Siguiente
          </Boton>
        </nav>
      ) : null}
      {lista ? (
        <MatricularTrabajadores
          cursoId={cursoId}
          empresaId={lista.curso.empresa_id}
          abierto={matriculando}
          onCerrar={() => {
            setMatriculando(false);
          }}
          onHecho={(r) => {
            setMatriculando(false);
            setExito(tx(textoResultado(r)));
            setOmitidas(r.omitidas);
            void cargar(busqueda, pagina);
          }}
        />
      ) : null}
      <VentanaMotivo
        accion={accion}
        onCerrar={() => {
          setAccion(null);
        }}
        onHecho={(mensaje) => {
          setAccion(null);
          setExito(mensaje);
          void cargar(busqueda, pagina);
        }}
      />
    </div>
  );
}

function VentanaMotivo({
  accion,
  onCerrar,
  onHecho,
}: {
  accion: Accion | null;
  onCerrar: () => void;
  onHecho: (mensaje: string) => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const [errorCampo, setErrorCampo] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (accion && !d.open) {
      setMotivo('');
      setErrorCampo(null);
      setErrorGeneral(null);
      d.showModal();
    } else if (!accion && d.open) {
      d.close();
    }
  }, [accion]);

  async function alConfirmar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!accion) return;
    const valido = validarMotivo(motivo);
    if (!valido.ok) {
      setErrorCampo(valido.error.mensaje);
      return;
    }
    setErrorCampo(null);
    setErrorGeneral(null);
    setGuardando(true);
    try {
      const nombre = accion.matricula.usuario.nombre;
      if (accion.tipo === 'extra') {
        await habilitarIntentoExtra(accion.matricula.id, valido.valor);
        onHecho(`Habilitaste un intento extra a ${nombre}.`);
      } else if (accion.matricula.intento_en_curso) {
        await anularIntento(accion.matricula.intento_en_curso.id, valido.valor);
        onHecho(`Anulaste el intento en curso de ${nombre}. No cuenta como intento.`);
      }
    } catch (e) {
      if (e instanceof ErrorApi) {
        const campo = e.campo('motivo');
        if (campo) setErrorCampo(campo);
        else setErrorGeneral(e.message);
      } else {
        setErrorGeneral('No pudimos completar la acción. Inténtalo de nuevo.');
      }
    } finally {
      setGuardando(false);
    }
  }

  const titulo = accion?.tipo === 'anular' ? 'Anular intento' : 'Habilitar intento extra';
  return (
    <dialog
      ref={dialogo}
      className={estilos.dialogo}
      aria-labelledby={`${id}-titulo`}
      onClose={onCerrar}
    >
      <form onSubmit={(e) => void alConfirmar(e)} noValidate>
        <h2 id={`${id}-titulo`}>{titulo}</h2>
        {accion ? (
          <p>
            {accion.tipo === 'anular'
              ? `El intento en curso de ${accion.matricula.usuario.nombre} se cerrará sin nota y no contará como intento.`
              : `${accion.matricula.usuario.nombre} podrá rendir la evaluación una vez más, sin esperar.`}
          </p>
        ) : null}
        {errorGeneral ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
        <div className="fs-campo">
          <label htmlFor={`${id}-motivo`} className="fs-campo__etiqueta">
            Motivo
          </label>
          <textarea
            id={`${id}-motivo`}
            className="fs-campo__control"
            rows={3}
            maxLength={MOTIVO_MAXIMO}
            value={motivo}
            required
            aria-invalid={errorCampo ? true : undefined}
            aria-describedby={errorCampo ? `${id}-error` : undefined}
            onChange={(e) => {
              setMotivo(e.target.value);
            }}
          />
          {errorCampo ? (
            <p id={`${id}-error`} className="fs-campo__error">
              {errorCampo}
            </p>
          ) : null}
        </div>
        <div className={estilos.dialogoAcciones}>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            variante={accion?.tipo === 'anular' ? 'peligro' : 'primario'}
            cargando={guardando}
          >
            {accion?.tipo === 'anular' ? 'Anular intento' : 'Habilitar intento'}
          </Boton>
        </div>
      </form>
    </dialog>
  );
}
