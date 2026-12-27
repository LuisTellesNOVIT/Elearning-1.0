// Datos de la demostración con dos marcas en la misma base (T-172 #625). Las personas son ficticias: DNI
// sin asignar en las demás semillas y correos en `.test`, un dominio que no existe. Las edades van en
// comentarios porque el modelo no las guarda; sirven para que cada familia encaje en su plan.
import type { Parentesco } from '../generado/client.js';

export const MARCA_DEMO = {
  clave: 'sanna',
  tipo: 'iafas',
  razon_social: 'SANNA',
  // RUC de demostración: ficticio, válido en módulo 11 (RN-ORG-01). No es el de la empresa real.
  ruc: '20999999205',
  nombre_portal: 'Escuela de Salud',
  dominio: 'escuela-salud.test',
  logo_url: '/marca/sanna-logo.svg',
  logo_blanco_url: '/marca/sanna-logo-blanco.svg',
  color_primario: '#007A41',
} as const;

/** Cursos de la marca (T-174). Los demás cursos generales de la base quedan para la predeterminada. */
export const CODIGOS_MARCA_DEMO: readonly string[] =
  'PRESIO,DIABET,INFART,COMER,CHEQ,MAMA,VPH,PROEST,PIEL,ANEMIA,EMBARA,LACTAN,VACUNA,NINOS,DIENTE,ANIMO,DORMIR,DENGUE,MEDIC,MAYOR'.split(
    ',',
  );

/** Los que tienen lecciones y evaluación, en el orden en que cada plan los asigna. */
export const CURSOS_COMPLETOS = ['PRESIO', 'DIABET', 'INFART', 'CHEQ', 'ANEMIA', 'ANIMO'] as const;

export interface AfiliadoDemo {
  dni: string;
  nombres: string;
  paterno: string;
  materno: string;
  parentesco: Parentesco | null;
}

export interface PlanDemo {
  razon_social: string;
  sedes: readonly string[];
  /** Rutas de T-174 que lleva todo el plan. */
  rutas: readonly string[];
  /** Titulares con niños en casa: su familia lleva además «Mamá y bebé». */
  con_ninos: readonly string[];
  /** De cada 100 inscripciones de la ruta: aprobadas, en curso y desaprobadas; el resto, sin empezar. */
  avance: { aprobado: number; en_curso: number; desaprobado: number };
  /** Nombres de `COMUNIDADES_DEMO`. */
  comunidades: readonly string[];
  /** Una familia por elemento: primero el titular. */
  familias: readonly (readonly AfiliadoDemo[])[];
}

const p = (
  dni: number,
  nombres: string,
  paterno: string,
  materno: string,
  parentesco: Parentesco | null = null,
): AfiliadoDemo => ({ dni: String(61_100_000 + dni), nombres, paterno, materno, parentesco });

export const PLANES_DEMO: readonly PlanDemo[] = [
  {
    // De 0 a 64 años. Solo los adultos tienen cuenta.
    razon_social: 'Plan SANNA Base',
    sedes: ['Lima', 'Arequipa'],
    rutas: ['Corazón sano', 'Detección temprana'],
    con_ninos: ['61100004'],
    avance: { aprobado: 58, en_curso: 20, desaprobado: 5 },
    comunidades: ['Corazón sano', 'Mamás y papás', 'Bienestar emocional', 'Mayores en marcha'],
    familias: [
      [
        p(1, 'Rosa Elena', 'Medina', 'Salas'), // 44
        p(2, 'Julio César', 'Paredes', 'Luna', 'conyuge'), // 47
        p(3, 'Camila', 'Paredes', 'Medina', 'hijo'), // 21
      ],
      [
        p(4, 'Martín', 'Arce', 'Villanueva'), // 38
        p(5, 'Gabriela', 'Núñez', 'Prado', 'conyuge'), // 36
      ],
      [
        p(6, 'Lucía', 'Bravo', 'Montes'), // 33
        p(7, 'Teresa', 'Montes', 'Rivas', 'padre_madre'), // 59
        p(8, 'Andrés', 'Bravo', 'Quiroz', 'padre_madre'), // 62
      ],
      [
        p(9, 'Fernando', 'Loayza', 'Tapia'), // 52
        p(10, 'Diego', 'Loayza', 'Campos', 'hijo'), // 24
      ],
      [
        p(11, 'Karina', 'Salcedo', 'Ortiz'), // 41
        p(12, 'Renzo', 'Gálvez', 'Mejía', 'conyuge'), // 43
        p(13, 'Valeria', 'Gálvez', 'Salcedo', 'hijo'), // 19
      ],
    ],
  },
  {
    // De 0 a 64 años.
    razon_social: 'Plan SANNA Total',
    sedes: ['Lima', 'Trujillo'],
    rutas: ['Corazón sano', 'Detección temprana'],
    con_ninos: ['61100014', '61100020'],
    avance: { aprobado: 74, en_curso: 14, desaprobado: 3 },
    comunidades: ['Corazón sano', 'Mamás y papás', 'Bienestar emocional'],
    familias: [
      [
        p(14, 'Paola', 'Rivero', 'Castañeda'), // 35
        p(15, 'Sebastián', 'Ugarte', 'León', 'conyuge'), // 37
        p(16, 'Mercedes', 'Castañeda', 'Rueda', 'padre_madre'), // 61
      ],
      [
        p(17, 'Eduardo', 'Zevallos', 'Pinto'), // 49
        p(18, 'Mónica', 'Barrientos', 'Solís', 'conyuge'), // 46
        p(19, 'Nicolás', 'Zevallos', 'Barrientos', 'hijo'), // 20
      ],
      [
        p(20, 'Claudia', 'Tello', 'Vera'), // 30
        p(21, 'Álvaro', 'Rosas', 'Peña', 'conyuge'), // 31
      ],
      [
        p(22, 'Ricardo', 'Benavides', 'Ponce'), // 55
        p(23, 'Liliana', 'Cáceres', 'Mora', 'conyuge'), // 53
        p(24, 'Adriana', 'Benavides', 'Cáceres', 'hijo'), // 26
      ],
    ],
  },
  {
    // De 65 años a más: parejas.
    razon_social: 'Plan SANNA 65+',
    sedes: ['Lima'],
    rutas: ['Adulto mayor'],
    con_ninos: [],
    avance: { aprobado: 58, en_curso: 22, desaprobado: 6 },
    comunidades: ['Corazón sano', 'Bienestar emocional', 'Mayores en marcha'],
    familias: [
      [
        p(25, 'Hortensia', 'Alarcón', 'Vidal'), // 71
        p(26, 'Manuel', 'Olivera', 'Reyes', 'conyuge'), // 74
      ],
      [
        p(27, 'Humberto', 'Cisneros', 'Lara'), // 68
        p(28, 'Elvira', 'Matos', 'Gil', 'conyuge'), // 67
      ],
      [
        p(29, 'Norma', 'Valdivia', 'Correa'), // 79
        p(30, 'Alberto', 'Farfán', 'Rey', 'conyuge'), // 82
      ],
    ],
  },
];

export interface CuentaGestionDemo {
  dni: string;
  nombres: string;
  paterno: string;
  materno: string;
  email: string;
  rol: 'admin_aseguradora' | 'admin_empresa' | 'supervisor';
  /** Razón social del plan; nulo en el administrador de la marca. */
  plan: string | null;
}

const DOMINIO = 'escuela-salud.test';

export const GESTION_DEMO: readonly CuentaGestionDemo[] = [
  {
    dni: '61100091',
    nombres: 'Carolina',
    paterno: 'Echevarría',
    materno: 'Ruiz',
    email: `administracion@${DOMINIO}`,
    rol: 'admin_aseguradora',
    plan: null,
  },
  {
    dni: '61100092',
    nombres: 'Javier',
    paterno: 'Montoya',
    materno: 'Silva',
    email: `gestor.base@${DOMINIO}`,
    rol: 'admin_empresa',
    plan: 'Plan SANNA Base',
  },
  {
    dni: '61100093',
    nombres: 'Daniela',
    paterno: 'Urrutia',
    materno: 'Vega',
    email: `gestor.total@${DOMINIO}`,
    rol: 'admin_empresa',
    plan: 'Plan SANNA Total',
  },
  {
    dni: '61100094',
    nombres: 'Óscar',
    paterno: 'Lizárraga',
    materno: 'Pons',
    email: `gestor.65@${DOMINIO}`,
    rol: 'admin_empresa',
    plan: 'Plan SANNA 65+',
  },
  {
    dni: '61100095',
    nombres: 'Natalia',
    paterno: 'Guerra',
    materno: 'Ibáñez',
    email: `asesor.base@${DOMINIO}`,
    rol: 'supervisor',
    plan: 'Plan SANNA Base',
  },
  {
    dni: '61100096',
    nombres: 'Mateo',
    paterno: 'Carrión',
    materno: 'Díaz',
    email: `asesor.65@${DOMINIO}`,
    rol: 'supervisor',
    plan: 'Plan SANNA 65+',
  },
];

/** `rosa.medina.61100001@…`: el DNI evita que dos personas choquen. */
export const correoAfiliado = (a: AfiliadoDemo): string => {
  const limpio = (t: string) =>
    (t.split(' ')[0] ?? '')
      .normalize('NFD')
      .replace(/[^a-z]/gi, '')
      .toLowerCase();
  return `${limpio(a.nombres)}.${limpio(a.paterno)}.${a.dni}@${DOMINIO}`;
};
