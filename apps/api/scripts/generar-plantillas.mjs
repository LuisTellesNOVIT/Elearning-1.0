// Genera la plantilla y el ejemplo de «Cargar por Excel» que publica la web (T-167 #614, RN-INT-21).
// Uso, con la API compilada: node apps/api/scripts/generar-plantillas.mjs
import { writeFile } from 'node:fs/promises';
import {
  generarEjemploPlanilla,
  generarPlantillaPlanilla,
} from '../dist/integraciones/emifast/plantilla-planilla.js';

const destino = new URL('../../web/public/plantillas/', import.meta.url);
await writeFile(
  new URL('plantilla-cliente-y-usuarios.xlsx', destino),
  await generarPlantillaPlanilla(),
);
await writeFile(
  new URL('ejemplo-cliente-y-usuarios.xlsx', destino),
  await generarEjemploPlanilla(),
);
