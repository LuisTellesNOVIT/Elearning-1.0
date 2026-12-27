import { MARCAS, marcaPorClave } from '@novit/reglas';
import type { Metadata } from 'next';
import { metadatosDeMarca } from '../../../../lib/app-instalada';
import { FormularioIngreso } from '../../ingresar/formulario-ingreso';

interface Props {
  params: Promise<{ marca: string }>;
}

/** Login de cada aseguradora: `/feseguros/ingresar` y `/sanna/ingresar` (T-173 #626). Otra clave, 404. */
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(MARCAS).map((marca) => ({ marca }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = marcaPorClave((await params).marca);
  return { ...metadatosDeMarca(m), title: `Ingresar · ${m.nombrePortal}` };
}

export default function PaginaIngresarMarca() {
  return <FormularioIngreso />;
}
