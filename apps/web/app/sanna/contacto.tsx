'use client';
/** Contacto de la demostración (T-173 #626): no envía ni guarda nada, y lo dice antes y después. */
import { Boton, CampoSeleccion, CampoTexto } from '@novit/ui';
import { useState } from 'react';
import estilos from './landing.module.css';

const ASUNTOS = [
  { valor: 'ingreso', etiqueta: 'No puedo ingresar' },
  { valor: 'cursos', etiqueta: 'Tengo una duda sobre un curso' },
  { valor: 'familia', etiqueta: 'Quiero inscribir a un familiar' },
];

export function Contacto() {
  const [enviado, setEnviado] = useState(false);
  return (
    <form
      className={estilos.contacto}
      aria-labelledby="titulo-contacto"
      onSubmit={(evento) => {
        evento.preventDefault();
        evento.currentTarget.reset();
        setEnviado(true);
      }}
    >
      <h2 id="titulo-contacto">¿Te ayudamos?</h2>
      <p>Formulario de demostración: lo que escribas no se envía ni se guarda.</p>
      <CampoTexto etiqueta="Tu nombre" name="nombre" autoComplete="off" required />
      <CampoSeleccion
        etiqueta="¿En qué te ayudamos?"
        name="asunto"
        marcador="Elige una opción"
        opciones={ASUNTOS}
        required
      />
      <Boton type="submit" bloque>
        Probar el formulario
      </Boton>
      <p role="status" className={estilos.contactoAviso}>
        {enviado ? 'Así se vería la confirmación. No se envió ni se guardó ningún dato.' : ''}
      </p>
    </form>
  );
}
