'use client';
/**
 * Buscador de la cabecera del trabajador (T-85 #440; P-178 #433, punto 9): busca solo cursos y lleva
 * al catálogo con `q`. Desde 1024 px el campo está siempre a la vista; en pantallas más angostas lo
 * abre la lupa (estilos `fs-buscador` de @novit/ui).
 */
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MAXIMO_BUSQUEDA, rutaCatalogo } from '../lib/cursos';
import { IconoBuscar } from './tarjeta-curso';

export function BuscadorCabecera() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  const idFormulario = useId();

  function alternar() {
    const abrir = !abierto;
    // El campo tiene que estar a la vista para recibir el foco.
    flushSync(() => {
      setAbierto(abrir);
    });
    if (abrir) campo.current?.focus();
  }

  function buscar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const q = texto.trim();
    if (q === '') return;
    setAbierto(false);
    setTexto('');
    router.push(rutaCatalogo(q));
  }

  return (
    <>
      <button
        type="button"
        className="fs-buscador__boton"
        aria-label="Abrir el buscador"
        aria-expanded={abierto}
        aria-controls={idFormulario}
        onClick={alternar}
      >
        <IconoBuscar />
      </button>
      <form
        id={idFormulario}
        role="search"
        className="fs-buscador"
        data-abierto={abierto}
        onSubmit={buscar}
      >
        <IconoBuscar />
        <input
          ref={campo}
          type="search"
          enterKeyHint="search"
          aria-label="Buscar en el catálogo"
          placeholder="Buscar cursos…"
          maxLength={MAXIMO_BUSQUEDA}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
          }}
        />
      </form>
    </>
  );
}
