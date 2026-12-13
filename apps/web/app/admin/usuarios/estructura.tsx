'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Casilla, Tarjeta } from '@novit/ui';
import { type SubmitEvent, useState } from 'react';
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
  const { titulo, campo, agregado } = TITULOS[tipo];
  const [error, setError] = useState<ErrorApi | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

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
      setAviso(agregado);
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
    if (!window.confirm(`¿Eliminar «${fila.nombre}»?`)) return;
    try {
      await pedir(`/${tipo}/${fila.id}`, { method: 'DELETE' });
      setAviso(`Se eliminó «${fila.nombre}».`);
      alCambiar();
    } catch (e) {
      setError(e instanceof ErrorApi ? e : null);
    }
  }

  return (
    <Tarjeta titulo={titulo} nivelTitulo={2}>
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
        {filas.map((fila) => (
          <li key={fila.id} className="usuarios-estructura__fila">
            <div>
              <div className="usuarios-persona__nombre">{fila.nombre}</div>
              <div className="usuarios-persona__detalle">
                {[fila.detalle, `${fila.usuarios} ${fila.usuarios === 1 ? 'usuario' : 'usuarios'}`]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
            {puedeGestionar ? (
              <Boton
                variante="texto"
                aria-label={`Eliminar ${fila.nombre}`}
                onClick={() => {
                  void eliminar(fila);
                }}
              >
                Eliminar
              </Boton>
            ) : null}
          </li>
        ))}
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
            etiqueta={campo}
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
              <Casilla name="alto_riesgo" value="si" etiqueta="Puesto de alto riesgo" />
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
