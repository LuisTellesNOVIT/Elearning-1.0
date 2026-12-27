// Datos semilla de la etapa 0 · Cimientos (issue #54): FeSeguros y Empresa Andina.
//
// Fuente: `docs/especificacion/plantillas/ejemplo-export-calificaciones.xlsx` (documento funcional §12):
// 4 sedes, 14 cargos y 48 trabajadores con su DNI, nombre, cargo y sede, tal como están en el Excel.
// La empresa, su póliza y la admin vienen del ejemplo de la API Emifast (07-api-rest.md); el RUC, de la
// decisión #13. Lo que la especificación no da (nivel y alto riesgo de los puestos, cuentas de admin,
// RUC de FeSeguros, correos) sigue la decisión #123, y los choques entre los casos de prueba y el
// Excel se resolvieron en la decisión #122: la semilla carga el Excel tal cual y los CP se ajustan.
//
// Todo es ficticio: los correos usan el dominio reservado .test y los RUC no son de empresas reales.
// Los cursos, bancos y las 247 calificaciones se cargan en las etapas 1 y 2 («cada etapa carga su parte»).

import type { EmpresaRubro, PuestoNivel } from '../generado/client.js';

/**
 * Contraseña de prueba de todas las cuentas de la semilla (CP-SEG-01). Solo se guarda su hash argon2id.
 * Está documentada en `.env.example`; la semilla nunca corre en producción.
 */
export const CLAVE_PRUEBAS = 'Planta2026';

/** Dominio reservado para los correos de Empresa Andina (RFC 2606): nunca llega a un buzón real. */
export const DOMINIO_CORREO_ANDINA = 'andina.test';

export const ASEGURADORA = {
  /** Marca predeterminada (T-172 #625). */
  clave: 'feseguros',
  razon_social: 'FeSeguros S.A.',
  /** Ficticio y válido en módulo 11 (RN-ORG-01). Decisión #123. */
  ruc: '20111111112',
  nombre_portal: 'Escuela de Prevención',
  dominio: 'escuela.fesegurosperu.com',
  logo_url: '/marca/feseguros-logo.png',
  logo_blanco_url: '/marca/feseguros-logo-blanco.png',
  color_primario: '#287DA1',
} as const;

export const EMPRESA = {
  razon_social: 'Empresa Andina S.A.C.',
  /** Decisión #13: válido en módulo 11. */
  ruc: '20512345671',
  rubro: 'mineria' satisfies EmpresaRubro,
  nro_poliza_sctr: 'SCTR-2026-004512',
  emifast_id: 'EMP-88412',
} as const;

export interface SedeSemilla {
  nombre: string;
  /** Departamento del Perú. Vacío si el Excel no permite deducirlo (#123). */
  region: string | null;
}

export const SEDES: readonly SedeSemilla[] = [
  { nombre: 'Administración', region: null },
  { nombre: 'Planta Lima', region: 'Lima' },
  { nombre: 'Sede Arequipa', region: 'Arequipa' },
  { nombre: 'Unidad Minera Sur', region: null },
];

export interface PuestoSemilla {
  nombre: string;
  nivel: PuestoNivel;
  alto_riesgo: boolean;
}

/**
 * Los 14 cargos del Excel. Nivel `operativo` por defecto (decisión #38), salvo «Supervisor SST», que es
 * `supervision` en el ejemplo de la API. `alto_riesgo` en false (decisión #123).
 */
export const PUESTOS: readonly PuestoSemilla[] = [
  'Almacenero',
  'Analista RR.HH.',
  'Asistente administrativo',
  'Ayudante de mina',
  'Electricista',
  'Maestro de obra',
  'Montacarguista',
  'Operador de equipo',
  'Operario de obra',
  'Operario de planta',
  'Recepcionista',
  'Soldador',
  'Supervisor SST',
  'Supervisor de turno',
].map((nombre): PuestoSemilla => ({
  nombre,
  nivel: nombre === 'Supervisor SST' ? 'supervision' : 'operativo',
  alto_riesgo: false,
}));

export interface PersonaSemilla {
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno?: string;
}

export interface TrabajadorSemilla extends PersonaSemilla {
  sede: string;
  puesto: string;
}

/**
 * Los 48 trabajadores del Excel, en su orden. El Excel trae un solo apellido; solo Norma Quispe tiene
 * el segundo (ejemplo de la API Emifast). Datos de los casos de prueba:
 * - 45392423 Norma Quispe: CP-SEG-01 (ingreso con DNI y contraseña) y CP-USR-03 (documento duplicado).
 * - 47706962 Silvia Ponce: CP-CAL-03 (buscar por DNI).
 * - 41671945 María Flores: se queda; CP-USR-01 pasa a usar 41671946 (decisión #122).
 */
export const TRABAJADORES: readonly TrabajadorSemilla[] = [
  {
    nro_documento: '42810343',
    nombres: 'Beatriz',
    apellido_paterno: 'Ñahui',
    sede: 'Administración',
    puesto: 'Recepcionista',
  },
  {
    nro_documento: '45024115',
    nombres: 'César',
    apellido_paterno: 'Linares',
    sede: 'Administración',
    puesto: 'Analista RR.HH.',
  },
  {
    nro_documento: '43097281',
    nombres: 'David',
    apellido_paterno: 'Pari',
    sede: 'Administración',
    puesto: 'Recepcionista',
  },
  {
    nro_documento: '48997858',
    nombres: 'Henry',
    apellido_paterno: 'Valdivia',
    sede: 'Administración',
    puesto: 'Asistente administrativo',
  },
  {
    nro_documento: '48617169',
    nombres: 'Kevin',
    apellido_paterno: 'Sulca',
    sede: 'Administración',
    puesto: 'Recepcionista',
  },
  {
    nro_documento: '45107072',
    nombres: 'Nancy',
    apellido_paterno: 'Ortiz',
    sede: 'Administración',
    puesto: 'Recepcionista',
  },
  {
    nro_documento: '41976828',
    nombres: 'Olga',
    apellido_paterno: 'Mamani',
    sede: 'Administración',
    puesto: 'Analista RR.HH.',
  },
  {
    nro_documento: '44518934',
    nombres: 'Pilar',
    apellido_paterno: 'Ayala',
    sede: 'Administración',
    puesto: 'Recepcionista',
  },
  {
    nro_documento: '42441057',
    nombres: 'Ana',
    apellido_paterno: 'Torres',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '41967825',
    nombres: 'Carlos',
    apellido_paterno: 'Ramos',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '40209031',
    nombres: 'Carmen',
    apellido_paterno: 'Huamán',
    sede: 'Planta Lima',
    puesto: 'Soldador',
  },
  {
    nro_documento: '44537923',
    nombres: 'Elena',
    apellido_paterno: 'Vargas',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '43923498',
    nombres: 'Gloria',
    apellido_paterno: 'Ccahuana',
    sede: 'Planta Lima',
    puesto: 'Montacarguista',
  },
  {
    nro_documento: '43798379',
    nombres: 'Jorge',
    apellido_paterno: 'Mendoza',
    sede: 'Planta Lima',
    puesto: 'Supervisor de turno',
  },
  {
    nro_documento: '47190293',
    nombres: 'José',
    apellido_paterno: 'Mamani',
    sede: 'Planta Lima',
    puesto: 'Montacarguista',
  },
  {
    nro_documento: '45747119',
    nombres: 'Lucía',
    apellido_paterno: 'Paredes',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '49249732',
    nombres: 'Luis',
    apellido_paterno: 'Quispe',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '41671945',
    nombres: 'María',
    apellido_paterno: 'Flores',
    sede: 'Planta Lima',
    puesto: 'Soldador',
  },
  {
    nro_documento: '41656017',
    nombres: 'Miguel',
    apellido_paterno: 'Condori',
    sede: 'Planta Lima',
    puesto: 'Supervisor de turno',
  },
  {
    nro_documento: '49361704',
    nombres: 'Patricia',
    apellido_paterno: 'Rojas',
    sede: 'Planta Lima',
    puesto: 'Montacarguista',
  },
  {
    nro_documento: '44003402',
    nombres: 'Pedro',
    apellido_paterno: 'Sánchez',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '47807870',
    nombres: 'Raúl',
    apellido_paterno: 'Chávez',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
  },
  {
    nro_documento: '49242600',
    nombres: 'Rosa',
    apellido_paterno: 'Díaz',
    sede: 'Planta Lima',
    puesto: 'Supervisor de turno',
  },
  {
    nro_documento: '46167228',
    nombres: 'Víctor',
    apellido_paterno: 'Salazar',
    sede: 'Planta Lima',
    puesto: 'Soldador',
  },
  {
    nro_documento: '42021859',
    nombres: 'Abel',
    apellido_paterno: 'Ramírez',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '42420821',
    nombres: 'Flor',
    apellido_paterno: 'Ticona',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '47952574',
    nombres: 'Freddy',
    apellido_paterno: 'Castro',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '48379821',
    nombres: 'Iván',
    apellido_paterno: 'Cárdenas',
    sede: 'Sede Arequipa',
    puesto: 'Operario de obra',
  },
  {
    nro_documento: '45807197',
    nombres: 'Julia',
    apellido_paterno: 'Coaquira',
    sede: 'Sede Arequipa',
    puesto: 'Operario de obra',
  },
  {
    nro_documento: '46502509',
    nombres: 'Lidia',
    apellido_paterno: 'Choque',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '42784052',
    nombres: 'Marco',
    apellido_paterno: 'Zapata',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '49890057',
    nombres: 'Renzo',
    apellido_paterno: 'Medina',
    sede: 'Sede Arequipa',
    puesto: 'Maestro de obra',
  },
  {
    nro_documento: '42664251',
    nombres: 'Rocío',
    apellido_paterno: 'Huaman',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '40292619',
    nombres: 'Sonia',
    apellido_paterno: 'Llanos',
    sede: 'Sede Arequipa',
    puesto: 'Almacenero',
  },
  {
    nro_documento: '44591946',
    nombres: 'Alberto',
    apellido_paterno: 'Gutiérrez',
    sede: 'Unidad Minera Sur',
    puesto: 'Operador de equipo',
  },
  {
    nro_documento: '41297935',
    nombres: 'Diana',
    apellido_paterno: 'Cruz',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
  },
  {
    nro_documento: '45540561',
    nombres: 'Edwin',
    apellido_paterno: 'Villca',
    sede: 'Unidad Minera Sur',
    puesto: 'Operador de equipo',
  },
  {
    nro_documento: '41438687',
    nombres: 'Fernando',
    apellido_paterno: 'Ríos',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
  },
  {
    nro_documento: '42442608',
    nombres: 'Hugo',
    apellido_paterno: 'Arce',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
  },
  {
    nro_documento: '42828882',
    nombres: 'Juan',
    apellido_paterno: 'Apaza',
    sede: 'Unidad Minera Sur',
    puesto: 'Electricista',
  },
  {
    nro_documento: '49444066',
    nombres: 'Karina',
    apellido_paterno: 'Soto',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
  },
  {
    nro_documento: '42496987',
    nombres: 'Mónica',
    apellido_paterno: 'Lazo',
    sede: 'Unidad Minera Sur',
    puesto: 'Electricista',
  },
  {
    nro_documento: '45392423',
    nombres: 'Norma',
    apellido_paterno: 'Quispe',
    apellido_materno: 'Huamán',
    sede: 'Unidad Minera Sur',
    puesto: 'Supervisor SST',
  },
  {
    nro_documento: '47706962',
    nombres: 'Silvia',
    apellido_paterno: 'Ponce',
    sede: 'Unidad Minera Sur',
    puesto: 'Electricista',
  },
  {
    nro_documento: '49907725',
    nombres: 'Teresa',
    apellido_paterno: 'Calla',
    sede: 'Unidad Minera Sur',
    puesto: 'Supervisor SST',
  },
  {
    nro_documento: '49061380',
    nombres: 'Wilmer',
    apellido_paterno: 'Tito',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
  },
  {
    nro_documento: '45379418',
    nombres: 'Yesenia',
    apellido_paterno: 'Puma',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
  },
  {
    nro_documento: '48475710',
    nombres: 'Óscar',
    apellido_paterno: 'Benites',
    sede: 'Unidad Minera Sur',
    puesto: 'Supervisor SST',
  },
];

export type RolSemilla = 'admin_empresa' | 'supervisor' | 'admin_aseguradora' | 'superadmin';

export interface CuentaSemilla extends PersonaSemilla {
  rol: RolSemilla;
  email: string;
  /** Solo para las cuentas de Empresa Andina. */
  sede?: string;
  puesto?: string;
  /**
   * Sedes de sus filas de supervisor en usuario_rol (RN-SEG-08, P-154 #316). Si falta, el supervisor
   * tiene una sola fila con `sede`.
   */
  sedes_supervisadas?: readonly string[];
}

/**
 * Cuentas con rol de gestión, además de los 48 trabajadores (decisión #123). Todas piden 2FA al
 * ingresar (RN-SEG-04); el superadmin registra su app autenticadora en el primer ingreso (decisión #7).
 */
export const CUENTAS: readonly CuentaSemilla[] = [
  {
    // Admin inicial que envía Emifast (07-api-rest.md); CP-SEG-05 y CP-SEG-09.
    rol: 'admin_empresa',
    nro_documento: '70000001',
    nombres: 'María',
    apellido_paterno: 'Fuentes',
    apellido_materno: 'Ríos',
    email: `maria.fuentes@${DOMINIO_CORREO_ANDINA}`,
  },
  {
    // Supervisora con alcance Planta Lima (CP-SEG-10), como en el prototipo.
    rol: 'supervisor',
    nro_documento: '40112233',
    nombres: 'Rosa',
    apellido_paterno: 'Delgado',
    apellido_materno: 'Ríos',
    email: `rosa.delgado@${DOMINIO_CORREO_ANDINA}`,
    sede: 'Planta Lima',
    puesto: 'Supervisor SST',
  },
  {
    // Supervisor de dos sedes: en «Modo charla» elige la sede (CP-ACT-38; T-48 #324, P-154 #316).
    rol: 'supervisor',
    nro_documento: '40334455',
    nombres: 'Jorge',
    apellido_paterno: 'Salazar',
    apellido_materno: 'Paredes',
    email: `jorge.salazar@${DOMINIO_CORREO_ANDINA}`,
    sede: 'Planta Lima',
    puesto: 'Supervisor SST',
    sedes_supervisadas: ['Planta Lima', 'Unidad Minera Sur'],
  },
  {
    rol: 'admin_aseguradora',
    nro_documento: '70000002',
    nombres: 'Valeria',
    apellido_paterno: 'Ruiz',
    apellido_materno: 'Prado',
    email: 'valeria.ruiz@feseguros.test',
  },
  {
    rol: 'superadmin',
    nro_documento: '70000003',
    nombres: 'Soporte',
    apellido_paterno: 'NOVIT',
    email: 'soporte@novit.test',
  },
];

/** Correo de prueba de un trabajador: nombre.apellido@andina.test, sin tildes ni eñes y en minúscula. */
export function correoDePrueba(nombres: string, apellido: string): string {
  const parte = (texto: string): string =>
    texto
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z]+/g, '');
  return `${parte(nombres)}.${parte(apellido)}@${DOMINIO_CORREO_ANDINA}`;
}
