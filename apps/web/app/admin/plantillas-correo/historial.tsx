'use client';
/** Quién cambió qué y cuándo en las plantillas de correo (T-135 #562): solo NOVIT. */
import { Alerta, Cargando, Silueta, Vacio, Ventana } from '@novit/ui';
import { useEffect, useState } from 'react';
import { useTexto } from '../../../components/marca';
import { fechaHoraLima } from '../automatizaciones/api';
import { type CambioHistorial, type Config, historialPlantillas, mensajeDeError } from './api';
import { textoMomento } from './borrador';
import estilos from './plantillas-correo.module.css';

const ACCIONES: Readonly<Record<string, string>> = {
  editar: 'Editó',
  activar: 'Activó',
  desactivar: 'Desactivó',
  restablecer: 'Volvió al original',
  probar: 'Envió una prueba de',
  modo_pruebas: 'Cambió el modo de pruebas',
};

const CAMPOS: Readonly<Record<string, string>> = {
  asunto: 'Asunto',
  mensaje: 'Mensaje',
  boton: 'Botón',
  activa: 'Estado',
  config: 'Momento de envío',
  dias: 'Días',
  modo_pruebas: 'Modo de pruebas',
  correo_pruebas: 'Correo que recibe todo',
  destino: 'Enviado a',
};

function valorVisible(campo: string, v: unknown): string {
  // Sin valor guardado, el modo de pruebas está encendido (RN-NOT-10).
  if (campo === 'modo_pruebas') return v === false ? 'apagado' : 'encendido';
  if (v === null || v === undefined)
    return campo === 'correo_pruebas' ? 'el del entorno' : 'original';
  if (campo === 'activa') return v === true ? 'activa' : 'desactivada';

  if (campo === 'config') return textoMomento(v as Config);
  return typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v);
}

function detalles(c: CambioHistorial): { campo: string; antes: string | null; despues: string }[] {
  return Object.entries(c.despues ?? {})
    .filter(([campo]) => campo in CAMPOS)
    .map(([campo, v]) => ({
      campo: CAMPOS[campo] ?? campo,
      antes: c.antes !== null && campo in c.antes ? valorVisible(campo, c.antes[campo]) : null,
      despues: valorVisible(campo, v),
    }))
    .filter((d) => d.antes !== d.despues);
}

export function Historial({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  return (
    <Ventana
      abierta={abierto}
      titulo="Historial de cambios"
      descripcion="Los últimos 50 cambios de las plantillas y del modo de pruebas."
      alCerrar={alCerrar}
      className={estilos.ventanaHistorial}
    >
      {abierto ? <Lista /> : null}
    </Ventana>
  );
}

function Lista() {
  const tx = useTexto();
  const [cambios, setCambios] = useState<CambioHistorial[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const vista = { vigente: true };
    historialPlantillas().then(
      (r) => {
        if (vista.vigente) setCambios(r.datos);
      },
      (e: unknown) => {
        if (vista.vigente) setError(mensajeDeError(e, 'No pudimos cargar el historial.'));
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, []);

  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (cambios === null) {
    return (
      <Cargando texto="Cargando el historial…">
        <Silueta lineas={5} />
      </Cargando>
    );
  }
  if (cambios.length === 0) return <Vacio texto="Aún no hay cambios." icono="reloj" />;
  return (
    <ol className={estilos.historial}>
      {cambios.map((c) => {
        const accion = c.accion.split('.').at(-1) ?? '';
        return (
          <li key={c.id}>
            <p>
              <strong>{c.usuario ?? 'NOVIT Learning'}</strong>{' '}
              {(ACCIONES[accion] ?? 'Cambió').toLocaleLowerCase('es-PE')}
              {c.nombre === null ? null : ` «${tx(c.nombre)}»`}
            </p>
            <small>
              {fechaHoraLima(c.creado_en)}
              {c.empresa === null ? null : ` · ${c.empresa}`}
            </small>
            {accion === 'activar' || accion === 'desactivar'
              ? null
              : detalles(c).map((d) => (
                  <p key={d.campo} className={estilos.cambio}>
                    <b>{d.campo}:</b> {d.antes === null ? null : <del>{d.antes}</del>}{' '}
                    <ins>{d.despues}</ins>
                  </p>
                ))}
          </li>
        );
      })}
    </ol>
  );
}
