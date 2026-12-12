import { marca } from '@novit/ui';

// Página temporal de la base técnica (#49). Las pantallas de producto llegan con sus historias.
export default function Inicio() {
  return (
    <main className="contenedor">
      <h1>{marca.nombrePortal}</h1>
      <p>NOVIT Learning · base técnica en construcción.</p>
    </main>
  );
}
