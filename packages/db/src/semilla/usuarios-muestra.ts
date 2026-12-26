// 100 usuarios de muestra (T-169 #617, pedido de NOVIT del 26/12/2026) para ver las métricas del
// Tablero con más datos: 60 en Empresa Andina y 40 en Transportes Cóndor, con ingresos, cursos y
// certificados variados. No tienen correo ni celular, así que no les llega ningún aviso, ni clave ni
// PIN, así que nadie puede entrar con ellos. Solo agrega: si un usuario ya existe, no lo toca.
import { createHash } from 'node:crypto';
import { codigoSemilla, generadaEn, sumarMeses } from './semilla-etapa-2.js';
import type { ClienteTransaccion } from './semilla.js';

const DIA = 24 * 60 * 60 * 1000;
export const TOTAL_MUESTRA = 100;
/** Los DNI de la muestra: 60900001 a 60900100. */
const PRIMER_DNI = 60_900_001;

const NOMBRES =
  'Luis,Rosa,Jorge,Carmen,Miguel,Ana,Víctor,Julia,Pedro,Elena,Raúl,Silvia,Óscar,Patricia,Hugo,Lidia,Walter,Nelly,Edwin,Marisol'.split(
    ',',
  );
const PATERNOS =
  'Quispe,Huamán,Flores,Mamani,Rojas,Condori,Vargas,Ramos,Chávez,Castillo,Salazar,Paredes,Ccori'.split(
    ',',
  );
const MATERNOS = 'Torres,Apaza,Medina,Cruz,Soto,Espinoza,Aguilar,Poma,Núñez,Cárdenas,Tello'.split(
  ',',
);

interface EmpresaMuestra {
  ruc: string;
  cantidad: number;
  cursos: readonly string[];
  sedes: readonly string[];
  puestos: readonly string[];
}

export const EMPRESAS_MUESTRA: readonly EmpresaMuestra[] = [
  {
    ruc: '20512345671',
    cantidad: 60,
    cursos: ['SST', 'EPP', 'INC'],
    sedes: ['Planta Lima', 'Unidad Minera Sur', 'Sede Arequipa', 'Administración'],
    puestos: ['Operario de planta', 'Ayudante de mina', 'Operador de equipo', 'Electricista'],
  },
  {
    ruc: '20603456786',
    cantidad: 40,
    cursos: ['SST', 'EPP', 'INC'],
    sedes: ['Terminal Callao', 'Base Arequipa', 'Taller Trujillo'],
    puestos: ['Conductor', 'Auxiliar de carga', 'Mecánico'],
  },
];

/** Número fijo de 0 a 99 para cada dato: la muestra sale igual en cada carga. */
const azar = (clave: string): number =>
  createHash('sha256').update(`muestra-100|${clave}`).digest().readUInt16BE(0) % 100;

const iso = (f: Date): string => f.toISOString().slice(0, 10);

export type SituacionCurso =
  | { tipo: 'no_iniciado' | 'en_curso'; asignado: number; plazo: number }
  | { tipo: 'vigente' | 'por_vencer' | 'vencido'; emitido: number };

/** Situación de un curso, en días antes de hoy (el plazo, en días desde hoy). */
export function situacionCurso(dni: string, curso: string, activado: boolean): SituacionCurso {
  const n = azar(`${dni}|${curso}`);
  const m = azar(`${dni}|${curso}|dias`);
  // 1 de cada 5 pendientes ya pasó su fecha límite.
  const plazo = m < 20 ? -(m + 1) : 5 + (m % 25);
  if (!activado) return { tipo: 'no_iniciado', asignado: 40, plazo };
  if (n < 62) return { tipo: 'vigente', emitido: 1 + ((m * m) % 300) };
  if (n < 69) return { tipo: 'por_vencer', emitido: 340 + (m % 20) };
  if (n < 76) return { tipo: 'vencido', emitido: 372 + (m % 60) };
  if (n < 90) return { tipo: 'en_curso', asignado: 40, plazo };
  return { tipo: 'no_iniciado', asignado: 40, plazo };
}

export interface ResumenMuestra {
  empresa: string;
  creados: number;
  ya_estaban: number;
  activados: number;
  matriculas: number;
  certificados: number;
}

/** Agrega los usuarios que falten. Debe correr dentro de una transacción, como dueño de las tablas. */
export async function cargarUsuariosMuestra(
  tx: ClienteTransaccion,
  hoy: Date,
): Promise<ResumenMuestra[]> {
  const rol = await tx.rol.findUniqueOrThrow({
    where: { clave: 'trabajador' },
    select: { id: true },
  });
  const hace = (dias: number) => new Date(hoy.getTime() - dias * DIA);
  const fecha = (dias: number) => new Date(`${iso(hace(dias))}T00:00:00Z`);
  const resumen: ResumenMuestra[] = [];
  let siguiente = PRIMER_DNI;

  for (const def of EMPRESAS_MUESTRA) {
    const empresa = await tx.empresa.findUniqueOrThrow({
      where: { ruc: def.ruc },
      select: { id: true, razon_social: true, nota_minima: true },
    });
    const cursos = await tx.curso.findMany({
      where: { empresa_id: null, codigo: { in: [...def.cursos] } },
      select: { id: true, codigo: true, version: true },
      orderBy: { codigo: 'asc' },
    });
    if (cursos.length !== def.cursos.length) {
      throw new Error(`Faltan cursos del catálogo para ${empresa.razon_social}.`);
    }
    const sedes: string[] = [];
    for (const nombre of def.sedes) {
      const s =
        (await tx.sede.findFirst({
          where: { empresa_id: empresa.id, nombre, eliminado_en: null },
          select: { id: true },
        })) ??
        (await tx.sede.create({ data: { empresa_id: empresa.id, nombre }, select: { id: true } }));
      sedes.push(s.id);
    }
    const puestos: string[] = [];
    for (const nombre of def.puestos) {
      const p =
        (await tx.puesto.findFirst({
          where: { empresa_id: empresa.id, nombre },
          select: { id: true },
        })) ??
        (await tx.puesto.create({
          data: { empresa_id: empresa.id, nombre, nivel: 'operativo', alto_riesgo: false },
          select: { id: true },
        }));
      puestos.push(p.id);
    }

    const dnis = Array.from({ length: def.cantidad }, () => String(siguiente++));
    const existentes = new Set(
      (
        await tx.usuario.findMany({
          where: { empresa_id: empresa.id, tipo_documento: 'dni', nro_documento: { in: dnis } },
          select: { nro_documento: true },
        })
      ).map((u) => u.nro_documento),
    );
    const r: ResumenMuestra = {
      empresa: empresa.razon_social,
      creados: 0,
      ya_estaban: existentes.size,
      activados: 0,
      matriculas: 0,
      certificados: 0,
    };
    for (const dni of dnis) {
      if (existentes.has(dni)) continue;
      const i = Number(dni) - PRIMER_DNI;
      const activado = azar(`${dni}|cuenta`) < 82;
      // 7 de cada 10 cuentas activadas entraron en los últimos 30 días; el resto, hace más.
      const dias = azar(`${dni}|dias`);
      const ultimo = !activado
        ? null
        : azar(`${dni}|ingreso`) < 70
          ? new Date(hace((dias * dias) % 29).getTime() - (dias + 1) * 60_000)
          : hace(32 + dias);
      const usuario = await tx.usuario.create({
        data: {
          empresa_id: empresa.id,
          sede_id: sedes[azar(`${dni}|sede`) % sedes.length] as string,
          puesto_id: puestos[azar(`${dni}|puesto`) % puestos.length] as string,
          tipo_documento: 'dni',
          nro_documento: dni,
          // 20 × 13 × 11 sin factores comunes por grupo: no se repite ningún nombre completo.
          nombres: NOMBRES[i % NOMBRES.length] as string,
          apellido_paterno: PATERNOS[i % PATERNOS.length] as string,
          apellido_materno: MATERNOS[i % MATERNOS.length] as string,
          estado: activado ? 'activo' : 'pre_matriculado',
          origen: 'importacion',
          debe_cambiar_password: false,
          ultimo_acceso: ultimo,
          roles: { create: { rol_id: rol.id } },
        },
        select: { id: true },
      });
      r.creados += 1;
      if (activado) r.activados += 1;

      for (const curso of cursos) {
        const s = situacionCurso(dni, curso.codigo, activado);
        const base = {
          empresa_id: empresa.id,
          usuario_id: usuario.id,
          curso_id: curso.id,
          nota_minima: empresa.nota_minima,
          version_curso: curso.version,
        };
        r.matriculas += 1;
        if ('asignado' in s) {
          const enCurso = s.tipo === 'en_curso';
          await tx.matricula.create({
            data: {
              ...base,
              origen: 'admin',
              estado: s.tipo,
              avance_pct: enCurso ? 20 + (azar(`${dni}|${curso.codigo}|avance`) % 60) : 0,
              fecha_limite: fecha(-s.plazo),
              iniciado_en: enCurso ? hace(10) : null,
              creado_en: hace(s.asignado),
            },
          });
          continue;
        }
        const emitido = fecha(s.emitido);
        const vence = sumarMeses(iso(emitido), 12);
        const nota = 14 + (azar(`${dni}|${curso.codigo}|nota`) % 7);
        const codigo = codigoSemilla(dni, curso.codigo, iso(emitido).slice(0, 4));
        const matricula = await tx.matricula.create({
          data: {
            ...base,
            origen: 'admin',
            estado: s.tipo === 'vencido' ? 'vencido' : 'aprobado',
            avance_pct: 100,
            iniciado_en: hace(s.emitido + 5),
            completado_en: hace(s.emitido),
            nota_final: nota,
            intentos_usados: 1,
            creado_en: hace(s.emitido + 15),
          },
          select: { id: true },
        });
        const certificado = await tx.certificado.create({
          data: {
            empresa_id: empresa.id,
            matricula_id: matricula.id,
            usuario_id: usuario.id,
            curso_id: curso.id,
            codigo,
            nota,
            emitido_en: emitido,
            vence_en: new Date(`${vence}T00:00:00Z`),
            estado: s.tipo,
            pdf_key: `certificados/semilla/${codigo}.pdf`,
            hash_verificacion: createHash('sha256')
              .update(`${codigo}|${dni}|${curso.codigo}|${nota}|${iso(emitido)}|${vence}`)
              .digest('hex'),
            creado_en: hace(s.emitido),
          },
          select: { id: true },
        });
        r.certificados += 1;
        if (s.tipo === 'vigente') continue;
        // RN-CER-05: «Por vencer» y «Vencido» ya tienen su matrícula de recertificación.
        const generada = generadaEn(vence);
        const nueva = await tx.matricula.create({
          data: { ...base, origen: 'recertificacion', estado: 'no_iniciado', creado_en: generada },
          select: { id: true },
        });
        r.matriculas += 1;
        await tx.recertificacion.create({
          data: {
            certificado_anterior_id: certificado.id,
            matricula_nueva_id: nueva.id,
            generada_en: generada,
            creado_en: generada,
          },
        });
      }
    }
    resumen.push(r);
  }
  return resumen;
}
