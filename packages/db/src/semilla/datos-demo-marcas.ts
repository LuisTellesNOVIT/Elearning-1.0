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
  color_primario: '#2A7B40',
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
  /** Solo en una empresa cliente (RN-ORG-10): el plan que contrató, su RUC y su rubro. */
  cliente?: { plan: string; ruc: string; rubro: 'industria' | 'servicios' };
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

/** Nombres y apellidos comunes en el Perú, combinados al azar: no son personas reales. */
export const DE_ELLA =
  'Milagros,Yesenia,Patricia,Carmen Rosa,Silvia,Jackeline,Maribel,Rocío,Vanessa,Flor de María,Gladys,Nelly,Ximena,Fiorella,Sonia,Pilar,Katherine,Lourdes,Beatriz,Marisol'.split(
    ',',
  );
export const DE_EL =
  'Jorge Luis,Víctor,Percy,Wilfredo,Miguel Ángel,Raúl,Hernán,Edwin,César,Rubén,Christian,Alonso,Felipe,Gustavo,Elmer,Walter,Joel,Iván,Marcos,Santiago'.split(
    ',',
  );
const JOVENES = 'Luciana,Joaquín,Antonella,Thiago,Ariana,Fabrizio,Brenda,Gonzalo'.split(',');
export const APELLIDOS =
  'Quispe,Huamán,Flores,Rojas,Chávez,Mamani,Ramos,Espinoza,Vásquez,Castillo,Condori,Palomino,Zegarra,Córdova,Yupanqui,Salazar,Aguirre,Delgado,Ccori,Miranda,Poma,Navarro,Ayala,Villegas,Cusi,Paz,Chumpitaz,Soto,Huerta,Bustamante,Carrasco,Meza,Olórtegui,Tapia,Valencia,Inga,Pizarro'.split(
    ',',
  );
const en = (lista: readonly string[], n: number): string => lista[n % lista.length] ?? '';

/**
 * Familias armadas en serie desde el DNI `61100000 + desde`, siempre iguales: una por cifra de `tamanos`.
 * 1 = solo el titular; 2 = con su cónyuge; 3 = además, un hijo mayor de edad.
 */
function familias(desde: number, tamanos: string): (readonly AfiliadoDemo[])[] {
  let dni = desde;
  return tamanos.split('').map((tamano, i) => {
    const k = desde * 3 + i;
    const ella = i % 2 === 0;
    const paterno = en(APELLIDOS, k * 5);
    const suMaterno = en(APELLIDOS, k * 5 + 11);
    const paternoConyuge = en(APELLIDOS, k * 5 + 17);
    const familia = [p(dni, en(ella ? DE_ELLA : DE_EL, dni * 7), paterno, suMaterno)];
    dni += 1;
    if (tamano >= '2') {
      const nombre = en(ella ? DE_EL : DE_ELLA, dni * 7);
      familia.push(p(dni, nombre, paternoConyuge, en(APELLIDOS, k * 5 + 23), 'conyuge'));
      dni += 1;
    }
    if (tamano >= '3') {
      const [padre, madre] = ella ? [paternoConyuge, paterno] : [paterno, paternoConyuge];
      familia.push(p(dni, en(JOVENES, k), padre, madre, 'hijo'));
      dni += 1;
    }
    return familia;
  });
}

/** Cuentas que no están activas, para mostrar cada estado. Las demás de la carga lo están. */
export const ESTADOS_DEMO: Readonly<Record<string, 'pre_matriculado' | 'inactivo' | 'bloqueado'>> =
  {
    '61100102': 'pre_matriculado',
    '61100125': 'pre_matriculado',
    '61100151': 'pre_matriculado',
    '61100304': 'pre_matriculado',
    '61100409': 'pre_matriculado',
    '61100110': 'inactivo',
    '61100160': 'inactivo',
    '61100310': 'inactivo',
    '61100115': 'bloqueado',
  };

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
      // Titulares y cónyuges de 27 a 62 años; hijos de 18 a 26.
      ...familias(101, '232322323232'),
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
      // Titulares y cónyuges de 27 a 64 años; hijos de 18 a 25.
      ...familias(141, '32232232323'),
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
      // De 65 a 84 años.
      ...familias(181, '2222222'),
    ],
  },
];

/**
 * Empresas cliente (RN-ORG-10): sus trabajadores son los titulares. Nombres y RUC inventados; los RUC
 * pasan el módulo 11 porque la base lo exige (RN-ORG-01).
 */
export const CLIENTES_DEMO: readonly PlanDemo[] = [
  {
    razon_social: 'Confecciones Valle Sereno Demo S.A.C.',
    cliente: { plan: 'Plan SANNA Total', ruc: '20999999302', rubro: 'industria' },
    sedes: ['Lima', 'Arequipa'],
    rutas: ['Corazón sano', 'Detección temprana'],
    con_ninos: [],
    avance: { aprobado: 60, en_curso: 20, desaprobado: 5 },
    comunidades: ['Corazón sano'],
    familias: familias(301, '1121112111211121112111211'),
  },
  {
    razon_social: 'Transportes Ruta Clara Demo S.A.C.',
    cliente: { plan: 'Plan SANNA Base', ruc: '20999999311', rubro: 'servicios' },
    sedes: ['Lima'],
    rutas: ['Corazón sano'],
    con_ninos: [],
    avance: { aprobado: 50, en_curso: 25, desaprobado: 5 },
    comunidades: ['Corazón sano'],
    familias: familias(401, '112111211121111'),
  },
];

/** Todo lo que tiene afiliados: los planes y, después, las empresas que contrataron uno. */
export const EMPRESAS_DEMO: readonly PlanDemo[] = [...PLANES_DEMO, ...CLIENTES_DEMO];

export interface CuentaGestionDemo {
  dni: string;
  nombres: string;
  paterno: string;
  materno: string;
  email: string;
  rol: 'admin_aseguradora' | 'admin_empresa' | 'supervisor';
  /** Razón social del plan o de la empresa cliente; nulo en el administrador de la marca. */
  plan: string | null;
  /** Solo un supervisor: su sede. Sin ella, la primera del plan. */
  sede?: string;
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
  {
    dni: '61100097',
    nombres: 'Rebeca',
    paterno: 'Sotelo',
    materno: 'Arana',
    email: `asesor.total@${DOMINIO}`,
    rol: 'supervisor',
    plan: 'Plan SANNA Total',
    sede: 'Trujillo',
  },
  {
    dni: '61100098',
    nombres: 'Hugo',
    paterno: 'Villacorta',
    materno: 'Peralta',
    email: `empresa.vallesereno@${DOMINIO}`,
    rol: 'admin_empresa',
    plan: 'Confecciones Valle Sereno Demo S.A.C.',
  },
  {
    dni: '61100099',
    nombres: 'Mariela',
    paterno: 'Oyola',
    materno: 'Cárdenas',
    email: `empresa.rutaclara@${DOMINIO}`,
    rol: 'admin_empresa',
    plan: 'Transportes Ruta Clara Demo S.A.C.',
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
