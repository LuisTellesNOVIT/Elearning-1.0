'use client';
/**
 * «Marca en pantalla» para el superadmin (T-173 #626): no pertenece a ninguna aseguradora, así que
 * elige con qué nombre, colores y palabras ve la consola. Solo cambia la apariencia: los datos y los
 * permisos son los mismos. Con una sola marca en la base no se muestra.
 */
import { CLAVE_MARCA_PREDETERMINADA } from '@novit/reglas';
import { CampoSeleccion } from '@novit/ui';
import { useEffect, useState } from 'react';
import { CLAVES_MARCA, ponerMarca } from '../lib/marca';
import { llamarApi } from '../lib/sesion';
import { useClaveMarca } from './marca';

interface MarcaPublica {
  clave: string;
  razon_social: string;
}

export function SelectorMarca() {
  const actual = useClaveMarca() ?? CLAVE_MARCA_PREDETERMINADA;
  const [marcas, setMarcas] = useState<MarcaPublica[]>([]);

  useEffect(() => {
    let vigente = true;
    void llamarApi<MarcaPublica[]>('/marcas', { metodo: 'GET' }).then((r) => {
      if (vigente && r.ok && Array.isArray(r.datos)) {
        setMarcas(r.datos.filter((m) => CLAVES_MARCA.includes(m.clave)));
      }
    });
    return () => {
      vigente = false;
    };
  }, []);

  if (marcas.length < 2) return null;
  return (
    <CampoSeleccion
      className="selector-marca"
      etiqueta="Marca en pantalla"
      ayuda="Cambia el nombre, los colores y las palabras. Los datos son los mismos."
      opciones={marcas.map((m) => ({ valor: m.clave, etiqueta: m.razon_social }))}
      value={actual}
      onChange={(evento) => {
        ponerMarca(evento.target.value, true);
      }}
    />
  );
}
