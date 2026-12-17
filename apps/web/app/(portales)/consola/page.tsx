import { redirect } from 'next/navigation';

/**
 * Entrada de la consola (superadmin y admin de aseguradora): el Tablero consolidado (T-69 #410,
 * decisión de NOVIT en #45). Reemplaza la pantalla provisional «Hola, {nombre}».
 */
export default function PaginaConsola(): never {
  redirect('/consola/tablero');
}
