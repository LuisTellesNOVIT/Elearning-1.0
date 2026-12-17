import { redirect } from 'next/navigation';

// La raíz lleva al ingreso; /ingresar envía a su portal a quien ya tiene sesión.
export default function Inicio() {
  redirect('/ingresar');
}
