'use client';
import { Alerta, Boton } from '@novit/ui';
import { useId, useState } from 'react';
import { type Categoria, eliminarCategoria, ErrorApi, renombrarCategoria } from './api';
import estilos from './encuestas.module.css';

/**
 * T-142 (#574): renombra y elimina las categorías de evaluación (RN-ENC-02). La que usa una pregunta
 * de cualquier versión, o una que todavía no se guarda, no se elimina y la pantalla dice por qué.
 */
export function AdministrarCategorias({
  categorias,
  enPantalla,
  onCategorias,
}: {
  categorias: readonly Categoria[];
  /** Categorías de las preguntas que se ven, guardadas o no. */
  enPantalla: ReadonlySet<string>;
  onCategorias: (c: Categoria[]) => void;
}) {
  const id = useId();
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const limpiar = () => {
    setError(null);
    setAviso(null);
  };

  async function guardar() {
    if (editando === null) return;
    limpiar();
    setOcupada(true);
    try {
      const c = await renombrarCategoria(editando.id, editando.nombre.trim());
      onCategorias(categorias.map((x) => (x.id === c.id ? c : x)));
      setEditando(null);
      setAviso(`Ahora se llama «${c.nombre}».`);
    } catch (e) {
      setError(
        e instanceof ErrorApi ? (e.campo('nombre') ?? e.message) : 'No pudimos cambiar el nombre.',
      );
    } finally {
      setOcupada(false);
    }
  }

  async function eliminar(c: Categoria) {
    limpiar();
    setEditando(null);
    if (!window.confirm(`¿Eliminar la categoría «${c.nombre}»?`)) return;
    setOcupada(true);
    try {
      await eliminarCategoria(c.id);
      onCategorias(categorias.filter((x) => x.id !== c.id));
      setAviso(`Se eliminó «${c.nombre}».`);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos eliminar la categoría.');
    } finally {
      setOcupada(false);
    }
  }

  return (
    <details className={estilos.administrar}>
      <summary>Administrar categorías ({categorias.length})</summary>
      <p className={estilos.ayuda}>
        El nombre nuevo se ve también en los resultados anteriores. Una categoría que ya se usó en
        una pregunta no se puede eliminar, para conservar esos resultados.
      </p>
      <div aria-live="polite">{aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}</div>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      <ul className={estilos.administrarLista}>
        {categorias.map((c) => {
          const usada = c.en_uso || enPantalla.has(c.id);
          return (
            <li key={c.id} className={estilos.administrarFila}>
              {editando?.id === c.id ? (
                <form
                  className={estilos.administrarFormulario}
                  onSubmit={(evento) => {
                    evento.preventDefault();
                    void guardar();
                  }}
                >
                  <input
                    className={estilos.input}
                    aria-label={`Nombre nuevo de ${c.nombre}`}
                    value={editando.nombre}
                    maxLength={50}
                    autoFocus
                    onChange={(evento) => {
                      setEditando({ id: c.id, nombre: evento.target.value });
                    }}
                  />
                  <Boton type="submit" cargando={ocupada}>
                    Guardar
                  </Boton>
                  <Boton
                    variante="texto"
                    disabled={ocupada}
                    onClick={() => {
                      limpiar();
                      setEditando(null);
                    }}
                  >
                    Cancelar
                  </Boton>
                </form>
              ) : (
                <>
                  <span className={estilos.administrarNombre}>
                    {c.nombre}
                    {usada ? (
                      <span id={`${id}-${c.id}`} className={estilos.ayuda}>
                        En uso
                      </span>
                    ) : null}
                  </span>
                  <Boton
                    variante="texto"
                    disabled={ocupada}
                    aria-label={`Renombrar ${c.nombre}`}
                    onClick={() => {
                      limpiar();
                      setEditando({ id: c.id, nombre: c.nombre });
                    }}
                  >
                    Renombrar
                  </Boton>
                  <Boton
                    variante="texto"
                    disabled={ocupada || usada}
                    aria-label={`Eliminar ${c.nombre}`}
                    aria-describedby={usada ? `${id}-${c.id}` : undefined}
                    onClick={() => {
                      void eliminar(c);
                    }}
                  >
                    Eliminar
                  </Boton>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
