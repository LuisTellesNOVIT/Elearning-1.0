'use client';
import {
  type ConfigPractica,
  listaPractica,
  MENSAJES_PRACTICA,
  PLAZOS_PRACTICA,
  type QuienRegistra,
  REPETICIONES_PRACTICA,
  type VigenciaPractica,
} from '@novit/reglas';
import { Alerta, Boton, Icono, Ventana } from '@novit/ui';
import { useState } from 'react';
import { Interruptor } from '../plantillas-correo/interruptor';
import { Botones, Fila } from '../repasos/controles';
import repasos from '../repasos/repasos.module.css';
import { ErrorApi } from '../usuarios/api';
import { type ConfiguracionPractica, guardarConfiguracion, usarGeneral } from './api';
import estilos from './practicas.module.css';
import { useTexto } from '../../../components/marca';

const QUIENES: readonly { valor: QuienRegistra; texto: string }[] = [
  { valor: 'supervisor_y_admin', texto: 'Supervisor y admin de empresa' },
  { valor: 'supervisor', texto: 'Solo supervisor' },
];
const VIGENCIAS: readonly { valor: VigenciaPractica; texto: string }[] = [
  { valor: 'certificado', texto: '1 año, con el certificado' },
  { valor: 'seis_meses', texto: '6 meses' },
];
const enDias = (n: number) => ({ valor: n, texto: `${String(n)} días` });

const valoresDe = (c: ConfiguracionPractica): ConfigPractica => ({
  activa: c.activa,
  cursos: c.cursos,
  plazo_dias: c.plazo_dias,
  quien_registra: c.quien_registra,
  repeticion_dias: c.repeticion_dias,
  vigencia: c.vigencia,
  avisar_correo: c.avisar_correo,
});

export function ConfiguracionPracticas({ inicial }: { inicial: ConfiguracionPractica }) {
  const tx = useTexto();
  const [guardada, setGuardada] = useState(inicial);
  const [v, setV] = useState<ConfigPractica>(() => valoresDe(inicial));
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [preguntando, setPreguntando] = useState(false);
  const cambios = JSON.stringify(v) !== JSON.stringify(valoresDe(guardada));

  const cambiar = (parte: Partial<ConfigPractica>) => {
    setV({ ...v, ...parte });
    setAviso(null);
  };

  async function enviar(pedido: () => Promise<ConfiguracionPractica>, exito: string) {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await pedido();
      setGuardada(r);
      setV(valoresDe(r));
      setAviso({ tono: 'exito', texto: exito });
    } catch (e) {
      setAviso({
        tono: 'error',
        texto:
          e instanceof ErrorApi
            ? (e.campos[0]?.mensaje ?? e.message)
            : 'No pudimos guardar los cambios. Inténtalo de nuevo.',
      });
    } finally {
      setOcupado(false);
      setPreguntando(false);
    }
  }

  return (
    <div className={repasos.configuracion}>
      <Origen
        c={guardada}
        alVolver={() => {
          setPreguntando(true);
        }}
      />
      <div className={repasos.dos}>
        <section className={repasos.panel} aria-label="Configuración de la práctica">
          <Fila
            titulo="Práctica activada"
            ayuda="Al desactivarla, nadie tiene prácticas por demostrar. Lo ya registrado se conserva."
          >
            <Interruptor
              encendido={v.activa}
              etiqueta="Práctica activada"
              alCambiar={() => {
                cambiar({ activa: !v.activa });
              }}
            />
          </Fila>
          <div className={repasos.opciones} inert={!v.activa} data-apagado={!v.activa || undefined}>
            <Fila
              titulo="Cursos con práctica"
              ayuda="Solo aparecen los que ya tienen su lista de pasos."
              debajo
            >
              <Cursos
                cursos={guardada.cursos_disponibles}
                elegidos={v.cursos}
                alCambiar={(cursos) => {
                  cambiar({ cursos });
                }}
              />
            </Fila>
            <Fila
              titulo="Plazo para demostrar"
              ayuda="Desde que aprueba. Pasado el plazo sigue pendiente, marcada «Fuera de plazo»."
              debajo
            >
              <Botones
                etiqueta="Plazo para demostrar"
                opciones={PLAZOS_PRACTICA.map(enDias)}
                valor={v.plazo_dias}
                alElegir={(plazo_dias) => {
                  cambiar({ plazo_dias });
                }}
              />
            </Fila>
            <Fila
              titulo="Quién la registra"
              ayuda="Nadie registra la suya. La de un supervisor la registra siempre el admin de empresa."
              debajo
            >
              <Botones
                etiqueta="Quién la registra"
                opciones={QUIENES}
                valor={v.quien_registra}
                alElegir={(quien_registra) => {
                  cambiar({ quien_registra });
                }}
              />
            </Fila>
            <Fila
              titulo="Repetición si queda por reforzar"
              ayuda="Vale para las prácticas que se registren desde ahora."
              debajo
            >
              <Botones
                etiqueta="Repetición si queda por reforzar"
                opciones={REPETICIONES_PRACTICA.map(enDias)}
                valor={v.repeticion_dias}
                alElegir={(repeticion_dias) => {
                  cambiar({ repeticion_dias });
                }}
              />
            </Fila>
            <Fila
              titulo="Cuánto vale demostrada"
              ayuda="Al vencer, vuelve a quedar pendiente. Vale para las que se registren desde ahora."
              debajo
            >
              <Botones
                etiqueta="Cuánto vale demostrada"
                opciones={VIGENCIAS}
                valor={v.vigencia}
                alElegir={(vigencia) => {
                  cambiar({ vigencia });
                }}
              />
            </Fila>
            <Fila
              titulo="Correo los lunes con sus pendientes"
              ayuda="Al supervisor; al admin, por las sedes sin supervisor. Desactivado, avisa solo en la campana."
            >
              <Interruptor
                encendido={v.avisar_correo}
                etiqueta="Correo los lunes con sus pendientes"
                alCambiar={() => {
                  cambiar({ avisar_correo: !v.avisar_correo });
                }}
              />
            </Fila>
          </div>
          <div className={repasos.guardar}>
            {aviso === null ? null : <Alerta tono={aviso.tono}>{aviso.texto}</Alerta>}
            <div className={repasos.botones}>
              <Boton
                cargando={ocupado && !preguntando}
                disabled={!cambios}
                onClick={() => {
                  if (v.cursos.length === 0) {
                    setAviso({ tono: 'error', texto: MENSAJES_PRACTICA.cursos });
                    return;
                  }
                  void enviar(() => guardarConfiguracion(v), 'Guardado.');
                }}
              >
                Guardar cambios
              </Boton>
              {cambios ? (
                <Boton
                  variante="secundario"
                  disabled={ocupado}
                  onClick={() => {
                    setV(valoresDe(guardada));
                    setAviso(null);
                  }}
                >
                  Descartar
                </Boton>
              ) : null}
            </div>
          </div>
        </section>
        {guardada.cursos_disponibles
          .filter((c) => v.cursos.includes(c.codigo))
          .map((c) => (
            <PasosDelCurso key={c.codigo} codigo={c.codigo} titulo={c.titulo} />
          ))}
      </div>
      <Ventana
        abierta={preguntando}
        titulo="¿Volver a la configuración general?"
        descripcion={tx(
          'Tu empresa dejará la suya y seguirá la de tu aseguradora, también cuando cambie.',
        )}
        alCerrar={() => {
          setPreguntando(false);
        }}
        acciones={
          <>
            <Boton
              variante="secundario"
              onClick={() => {
                setPreguntando(false);
              }}
            >
              Cancelar
            </Boton>
            <Boton
              cargando={ocupado}
              onClick={() => void enviar(usarGeneral, 'Listo: desde ahora vale la general.')}
            >
              Usar la general
            </Boton>
          </>
        }
      />
    </div>
  );
}

/** De quién es lo que se ve (RN-PRA-01). */
function Origen({ c, alVolver }: { c: ConfiguracionPractica; alVolver: () => void }) {
  const n = c.empresas_con_propia;
  return (
    <p className={repasos.origen}>
      <Icono nombre="info" tamano={20} />
      <span>
        {c.general ? (
          <>
            <strong>Configuración general.</strong> Vale para todas las empresas
            {n === 0
              ? '. Cada una puede ajustar la suya.'
              : `, menos ${n === 1 ? '1 que tiene' : `${String(n)} que tienen`} la suya.`}
          </>
        ) : c.origen === 'empresa' ? (
          <strong>Tu empresa tiene su propia configuración.</strong>
        ) : (
          <>
            <strong>Tu empresa sigue la configuración general.</strong> Si la cambias aquí, tu
            empresa tendrá la suya.
          </>
        )}
      </span>
      {!c.general && c.origen === 'empresa' ? (
        <Boton variante="secundario" onClick={alVolver}>
          Usar la general
        </Boton>
      ) : null}
    </p>
  );
}

function Cursos({
  cursos,
  elegidos,
  alCambiar,
}: {
  cursos: ConfiguracionPractica['cursos_disponibles'];
  elegidos: readonly string[];
  alCambiar: (codigos: string[]) => void;
}) {
  if (cursos.length === 0) {
    return <p className={estilos.apoyo}>Ningún curso publicado tiene lista de pasos todavía.</p>;
  }
  return (
    <fieldset className={repasos.cursos}>
      <legend>
        {elegidos.length === 1 ? '1 curso elegido' : `${String(elegidos.length)} cursos elegidos`}
      </legend>
      {cursos.map((c) => (
        <label key={c.codigo}>
          <input
            type="checkbox"
            checked={elegidos.includes(c.codigo)}
            onChange={(e) => {
              alCambiar(
                e.target.checked
                  ? [...elegidos, c.codigo].sort()
                  : elegidos.filter((x) => x !== c.codigo),
              );
            }}
          />
          <span>
            {c.titulo} <small>· {c.pasos} pasos</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Los pasos que verá quien registra. */
function PasosDelCurso({ codigo, titulo }: { codigo: string; titulo: string }) {
  const id = `pasos-${codigo}`;
  return (
    <section className={estilos.panel} aria-labelledby={id}>
      <h2 id={id} className={estilos.subtitulo}>
        Pasos de {titulo}
      </h2>
      <ol className={estilos.lista}>
        {(listaPractica(codigo)?.pasos ?? []).map((p) => (
          <li key={p.id}>
            <strong>{p.titulo}</strong>
            {p.critico ? <span className={estilos.critico}> · paso crítico</span> : null}
            <small>{p.detalle}</small>
          </li>
        ))}
      </ol>
      <p className={estilos.apoyo}>
        Si un paso crítico queda «A reforzar», la pantalla pide detener la tarea.
      </p>
    </section>
  );
}
