'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Casilla, Tarjeta } from '@novit/ui';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import {
  type Area,
  enviarJson,
  ErrorApi,
  NIVELES,
  type NivelPuesto,
  pedir,
  type Puesto,
  type Sede,
} from './api';
import { useTexto } from '../../../components/marca';

type Tipo = 'sedes' | 'areas' | 'puestos';

interface Props {
  sedes: readonly Sede[];
  areas: readonly Area[];
  puestos: readonly Puesto[];
  puedeGestionar: boolean;
  alCambiar: () => void;
}

const TITULOS: Record<Tipo, { titulo: string; campo: string; agregado: string }> = {
  sedes: { titulo: 'Sedes', campo: 'Nombre de la sede', agregado: 'Se agregó la sede.' },
  areas: { titulo: 'Áreas', campo: 'Nombre del área', agregado: 'Se agregó el área.' },
  puestos: { titulo: 'Puestos', campo: 'Nombre del puesto', agregado: 'Se agregó el puesto.' },
};

const OPCIONES_NIVEL = (Object.keys(NIVELES) as NivelPuesto[]).map((n) => ({
  valor: n,
  etiqueta: NIVELES[n],
}));

/**
 * Sedes, áreas y puestos de la empresa (07 §2): nombre de 2 a 80 caracteres, único sin
 * mayúsculas ni tildes (RN-ORG-04); no se eliminan con trabajadores asignados (RN-ORG-05).
 */
export function Estructura({ sedes, areas, puestos, puedeGestionar, alCambiar }: Props) {
  return (
    <div className="usuarios-estructura">
      <Bloque
        tipo="sedes"
        filas={sedes.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          detalle: s.region,
          usuarios: s.usuarios_asignados,
          region: s.region,
          direccion: s.direccion,
        }))}
        puedeGestionar={puedeGestionar}
        alCambiar={alCambiar}
      />
      <Bloque
        tipo="areas"
        filas={areas.map((a) => ({
          id: a.id,
          nombre: a.nombre,
          detalle: null,
          usuarios: a.usuarios_asignados,
        }))}
        puedeGestionar={puedeGestionar}
        alCambiar={alCambiar}
      />
      <Bloque
        tipo="puestos"
        filas={puestos.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          detalle: `${NIVELES[p.nivel]}${p.alto_riesgo ? ' · alto riesgo' : ''}`,
          usuarios: p.usuarios_asignados,
          nivel: p.nivel,
          alto_riesgo: p.alto_riesgo,
        }))}
        puedeGestionar={puedeGestionar}
        alCambiar={alCambiar}
      />
    </div>
  );
}

interface Fila {
  id: string;
  nombre: string;
  detalle: string | null;
  usuarios: number;
  region?: string | null;
  direccion?: string | null;
  nivel?: NivelPuesto;
  alto_riesgo?: boolean;
}

function Bloque({
  tipo,
  filas,
  puedeGestionar,
  alCambiar,
}: {
  tipo: Tipo;
  filas: readonly Fila[];
  puedeGestionar: boolean;
  alCambiar: () => void;
}) {
  const tx = useTexto();
  const { titulo, campo, agregado } = TITULOS[tipo];
  const [error, setError] = useState<ErrorApi | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);

  async function agregar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    const cuerpo: Record<string, unknown> = { nombre: datos.get('nombre') };
    if (tipo === 'puestos') {
      cuerpo.nivel = datos.get('nivel');
      cuerpo.alto_riesgo = datos.get('alto_riesgo') === 'si';
    }
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      await pedir(`/${tipo}`, enviarJson('POST', cuerpo));
      formulario.reset();
      setAviso(tx(agregado));
      alCambiar();
    } catch (e) {
      setError(e instanceof ErrorApi ? e : null);
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar(fila: Fila) {
    setError(null);
    setAviso(null);
    setEditando(null);
    if (!window.confirm(`¿Eliminar «${fila.nombre}»?`)) return;
    try {
      await pedir(`/${tipo}/${fila.id}`, { method: 'DELETE' });
      setAviso(`Se eliminó «${fila.nombre}».`);
      alCambiar();
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No pudimos eliminarlo.'));
    }
  }

  return (
    <Tarjeta titulo={tx(titulo)} nivelTitulo={2}>
      <div aria-live="polite">
        {error !== null && error.campos.length === 0 ? (
          <Alerta tono="error" role="alert">
            {error.message}
          </Alerta>
        ) : null}
        {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
      </div>
      {filas.length === 0 ? (
        <p className="usuarios-vacio">Todavía no hay {titulo.toLowerCase()}.</p>
      ) : null}
      <ul className="usuarios-estructura__lista">
        {filas.map((fila) =>
          fila.id === editando ? (
            <li key={fila.id} className="usuarios-estructura__edicion">
              <EditarFila
                tipo={tipo}
                fila={fila}
                alCancelar={() => {
                  setEditando(null);
                }}
                alGuardar={(nombre) => {
                  setEditando(null);
                  setAviso(`Se guardaron los cambios de «${nombre}».`);
                  alCambiar();
                }}
              />
            </li>
          ) : (
            <li key={fila.id} className="usuarios-estructura__fila">
              <div>
                <div className="usuarios-persona__nombre">{fila.nombre}</div>
                <div className="usuarios-persona__detalle">
                  {[
                    fila.detalle,
                    `${fila.usuarios} ${fila.usuarios === 1 ? 'usuario' : 'usuarios'}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              {puedeGestionar ? (
                <div className="usuarios-estructura__acciones">
                  <Boton
                    variante="texto"
                    aria-label={`Editar ${fila.nombre}`}
                    onClick={() => {
                      setError(null);
                      setAviso(null);
                      setEditando(fila.id);
                    }}
                  >
                    Editar
                  </Boton>
                  <Boton
                    variante="texto"
                    aria-label={`Eliminar ${fila.nombre}`}
                    onClick={() => {
                      void eliminar(fila);
                    }}
                  >
                    Eliminar
                  </Boton>
                </div>
              ) : null}
            </li>
          ),
        )}
      </ul>
      {puedeGestionar ? (
        <form
          className="usuarios-estructura__formulario"
          noValidate
          onSubmit={(evento) => {
            void agregar(evento);
          }}
        >
          <CampoTexto
            name="nombre"
            etiqueta={tx(campo)}
            maxLength={80}
            required
            error={error?.campo('nombre') ?? null}
          />
          {tipo === 'puestos' ? (
            <>
              <CampoSeleccion
                name="nivel"
                etiqueta="Nivel"
                opciones={OPCIONES_NIVEL}
                defaultValue="operativo"
                required
                error={error?.campo('nivel') ?? null}
              />
              <Casilla name="alto_riesgo" value="si" etiqueta={tx('Puesto de alto riesgo')} />
            </>
          ) : null}
          <Boton type="submit" variante="secundario" cargando={guardando}>
            Agregar
          </Boton>
        </form>
      ) : null}
    </Tarjeta>
  );
}

/**
 * T-141 (#573): edita una sede, un área o un puesto en su sitio (PATCH, RN-ORG-04). El error del
 * nombre queda junto al campo y lo escrito no se pierde.
 */
function EditarFila({
  tipo,
  fila,
  alCancelar,
  alGuardar,
}: {
  tipo: Tipo;
  fila: Fila;
  alCancelar: () => void;
  alGuardar: (nombre: string) => void;
}) {
  const tx = useTexto();
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  useEffect(() => {
    formulario.current?.querySelector('input')?.focus();
  }, []);

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const cuerpo: Record<string, unknown> = { nombre: datos.get('nombre') };
    if (tipo === 'sedes') {
      cuerpo.region = datos.get('region');
      cuerpo.direccion = datos.get('direccion');
    }
    if (tipo === 'puestos') {
      cuerpo.nivel = datos.get('nivel');
      cuerpo.alto_riesgo = datos.get('alto_riesgo') === 'si';
    }
    setGuardando(true);
    setError(null);
    try {
      const guardada = await pedir<{ nombre: string }>(
        `/${tipo}/${fila.id}`,
        enviarJson('PATCH', cuerpo),
      );
      alGuardar(guardada.nombre);
    } catch (e) {
      setError(
        e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No pudimos guardar los cambios.'),
      );
      setGuardando(false);
    }
  }

  const nombreError = error?.campo('nombre') ?? null;
  return (
    <form
      ref={formulario}
      className="usuarios-estructura__formulario"
      aria-label={`Editar ${fila.nombre}`}
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      {error !== null && error.campos.length === 0 ? (
        <Alerta tono="error" role="alert">
          {error.message}
        </Alerta>
      ) : null}
      <CampoTexto
        name="nombre"
        etiqueta={tx(TITULOS[tipo].campo)}
        defaultValue={fila.nombre}
        maxLength={80}
        required
        error={nombreError}
      />
      {tipo === 'sedes' ? (
        <>
          <CampoTexto
            name="region"
            etiqueta="Región (opcional)"
            defaultValue={fila.region ?? ''}
            maxLength={40}
            error={error?.campo('region') ?? null}
          />
          <CampoTexto
            name="direccion"
            etiqueta="Dirección (opcional)"
            defaultValue={fila.direccion ?? ''}
            maxLength={200}
            error={error?.campo('direccion') ?? null}
          />
        </>
      ) : null}
      {tipo === 'puestos' ? (
        <>
          <CampoSeleccion
            name="nivel"
            etiqueta="Nivel"
            opciones={OPCIONES_NIVEL}
            defaultValue={fila.nivel}
            required
            error={error?.campo('nivel') ?? null}
          />
          <Casilla
            name="alto_riesgo"
            value="si"
            etiqueta={tx('Puesto de alto riesgo')}
            defaultChecked={fila.alto_riesgo}
          />
        </>
      ) : null}
      <div className="usuarios-estructura__acciones">
        <Boton type="submit" cargando={guardando}>
          Guardar cambios
        </Boton>
        <Boton variante="texto" onClick={alCancelar} disabled={guardando}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
