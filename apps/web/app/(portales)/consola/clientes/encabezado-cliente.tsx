'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiClientes } from './api';
import estilos from './clientes.module.css';

/**
 * Encabezado de las pantallas de una empresa en la consola (T-70 #411): «← Volver al cliente» y la
 * razón social, para que el admin de aseguradora y el superadmin sepan de qué empresa son los datos.
 * Si el detalle no carga, queda solo el enlace: la pantalla muestra su propio error.
 */
export function EncabezadoCliente({ id }: { id: string }) {
  const [razonSocial, setRazonSocial] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    apiClientes.detalle(id).then(
      (d) => {
        if (vigente) setRazonSocial(d.razon_social);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [id]);

  return (
    <div className={estilos.encabezadoCliente}>
      <Link className={estilos.volver} href={`/consola/clientes/${id}`}>
        ← Volver al cliente
      </Link>
      {razonSocial !== null ? <h2 className={estilos.titulo}>{razonSocial}</h2> : null}
    </div>
  );
}
