// Comunidades de la demostración de salud (T-172 #625): pocas publicaciones ficticias de convivencia.
// A propósito no hay consejos médicos, síntomas, diagnósticos ni tratamientos de nadie.
import { miembrosEsperados } from '@novit/reglas';
import type { PlanDemo } from './datos-demo-marcas.js';
import type { ClienteTransaccion } from './semilla.js';
import { puntosDeComunidad } from './semilla-etapa-4.js';

const DIA = 24 * 60 * 60 * 1000;

export interface PublicacionDemo {
  /** Nulo = quien modera; un número = ese afiliado del plan, dando la vuelta si no hay tantos. */
  autor: number | null;
  tipo: 'anuncio' | 'pregunta' | 'practica' | 'encuesta' | 'evento';
  texto: string;
  dias: number;
  opciones?: readonly string[];
  /** Evento: días desde hoy y lugar. */
  evento?: { en_dias: number; lugar: string };
  comentarios?: readonly (readonly [autor: number, texto: string])[];
  /** El primer comentario es la mejor respuesta (RN-COM-03). */
  resuelta?: true;
  /** Cuántos afiliados reaccionan o votan. */
  participan: number;
}

export type CatalogoComunidades = Readonly<
  Record<string, { descripcion: string; publicaciones: readonly PublicacionDemo[] }>
>;

export const COMUNIDADES_DEMO: CatalogoComunidades = {
  'Corazón sano': {
    descripcion: 'Caminatas, recetas de casa y ánimo para terminar los cursos de la ruta.',
    publicaciones: [
      {
        autor: null,
        tipo: 'anuncio',
        texto:
          'Bienvenidos. Aquí compartimos paseos, recetas de casa y ánimo para terminar los cursos. Las dudas sobre tu salud, siempre con tu médico.',
        dias: 26,
        participan: 5,
      },
      {
        autor: 4,
        tipo: 'pregunta',
        texto: '¿Qué parque recomiendan para caminar en familia los domingos?',
        dias: 12,
        resuelta: true,
        comentarios: [
          [0, 'A nosotros nos gusta el malecón: hay sombra y bancas para descansar.'],
          [2, 'Nosotros vamos temprano, que hay menos gente. Avisen y nos sumamos.'],
        ],
        participan: 4,
      },
      {
        autor: 1,
        tipo: 'encuesta',
        texto: '¿A qué hora les acomoda más una caminata en grupo?',
        opciones: ['Temprano', 'Al mediodía', 'Al final de la tarde'],
        dias: 4,
        participan: 6,
      },
    ],
  },
  'Mamás y papás': {
    descripcion: 'Para acompañarnos en la crianza: ideas, cuentos y organización de la casa.',
    publicaciones: [
      {
        autor: null,
        tipo: 'anuncio',
        texto:
          'Este espacio es para acompañarnos en la crianza. Por respeto a los niños, no compartan sus fotos ni sus datos de salud.',
        dias: 24,
        participan: 4,
      },
      {
        autor: 3,
        tipo: 'pregunta',
        texto: '¿Qué cuentos les gustan a sus hijos antes de dormir?',
        dias: 9,
        resuelta: true,
        comentarios: [
          [5, 'En casa piden siempre los de animales. Inventamos las voces entre todos.'],
          [0, 'A la mía le gustaban las historias de la selva. ¡Ahora me las cuenta ella!'],
        ],
        participan: 5,
      },
      {
        autor: 5,
        tipo: 'practica',
        texto:
          'Pusimos un calendario en la refrigeradora con los turnos y las citas de todos. Ya no se nos pasa nada.',
        dias: 3,
        participan: 6,
      },
    ],
  },
  'Bienestar emocional': {
    descripcion: 'Un lugar tranquilo para conversar de descanso, pasatiempos y buen trato.',
    publicaciones: [
      {
        autor: null,
        tipo: 'anuncio',
        texto:
          'Aquí nos tratamos con respeto y lo que se conversa se queda aquí. No es un servicio de atención: para eso están los profesionales de salud.',
        dias: 22,
        participan: 5,
      },
      {
        autor: 0,
        tipo: 'pregunta',
        texto: '¿Qué pasatiempo retomaron este año?',
        dias: 7,
        resuelta: true,
        comentarios: [
          [4, 'Volví a tocar guitarra. Los vecinos todavía me tienen paciencia.'],
          [1, 'El huerto: ya tenemos albahaca y ají en el balcón.'],
        ],
        participan: 5,
      },
    ],
  },
  'Mayores en marcha': {
    descripcion: 'Encuentros, juegos y tecnología sin apuro, para mayores y quienes los acompañan.',
    publicaciones: [
      {
        autor: null,
        tipo: 'evento',
        texto: 'Tarde de juegos de mesa y conversación. Traigan su juego favorito y a la familia.',
        evento: { en_dias: 12, lugar: 'Salón comunal' },
        dias: 5,
        participan: 4,
      },
      {
        autor: 2,
        tipo: 'pregunta',
        texto: '¿Quién nos enseña a hacer videollamadas con los nietos?',
        dias: 10,
        comentarios: [
          [3, 'Yo puedo ayudar. Llevo mi celular a la tarde de juegos.'],
          [1, 'Me apunto, siempre se me va la cámara al techo.'],
        ],
        participan: 4,
      },
    ],
  },
};

/** Crea las comunidades que falten en el plan; una que ya existe no se toca. */
export async function cargarComunidadesDemo(
  tx: ClienteTransaccion,
  planId: string,
  def: Pick<PlanDemo, 'comunidades'>,
  hoy: Date,
  catalogo: CatalogoComunidades = COMUNIDADES_DEMO,
): Promise<{ comunidades: number; publicaciones: number }> {
  const hecho = { comunidades: 0, publicaciones: 0 };
  const filas = await tx.usuario.findMany({
    where: { empresa_id: planId, eliminado_en: null },
    orderBy: { nro_documento: 'asc' },
    select: {
      id: true,
      estado: true,
      sede_id: true,
      roles: { select: { rol: { select: { clave: true } } } },
    },
  });
  const con = (rol: string) =>
    filas.filter((u) => u.roles.some((x) => x.rol.clave === rol)).map((u) => u.id);
  const afiliados = con('trabajador');
  // Modera el asesor de salud; en un plan sin asesor publica el gestor, que no es miembro (RN-COM-09).
  const modera = con('supervisor')[0];
  const anfitrion = modera ?? con('admin_empresa')[0];
  if (anfitrion === undefined || afiliados.length === 0) return hecho;
  const quien = (n: number): string => afiliados[n % afiliados.length] ?? anfitrion;

  for (const nombre of def.comunidades) {
    const base = catalogo[nombre];
    if (base === undefined) throw new Error(`No está la comunidad «${nombre}».`);
    if ((await tx.comunidad.count({ where: { empresa_id: planId, nombre } })) > 0) continue;
    const datos = { tipo: 'tema', abierta: true, estado: 'activa' } as const;
    const miembros =
      miembrosEsperados(
        { ...datos, sede_id: null, curso_id: null },
        filas.map((u) => ({
          id: u.id,
          estado: u.estado,
          sede_id: u.sede_id,
          es_admin_empresa: u.roles.some((x) => x.rol.clave === 'admin_empresa'),
          cursos: [],
        })),
      ) ?? [];
    const { id: comunidad_id } = await tx.comunidad.create({
      data: { empresa_id: planId, nombre, descripcion: base.descripcion, ...datos },
      select: { id: true },
    });
    await tx.miembroComunidad.createMany({
      data: miembros.map((usuario_id) => ({
        comunidad_id,
        usuario_id,
        rol: usuario_id === modera ? ('moderador' as const) : ('miembro' as const),
      })),
    });
    hecho.comunidades += 1;
    for (const [i, p] of base.publicaciones.entries()) {
      const autor_id = p.autor === null ? anfitrion : quien(p.autor);
      // Entre las 9 y las 12 h de Lima.
      const hace = (dias: number, minutos = 0) =>
        new Date(
          Date.parse(`${hoy.toISOString().slice(0, 10)}T14:00:00Z`) -
            dias * DIA +
            (i * 47 + minutos) * 60_000,
        );
      const creado_en = hace(p.dias);
      const { id: publicacion_id } = await tx.publicacion.create({
        data: {
          comunidad_id,
          autor_id,
          tipo: p.tipo,
          texto: p.texto,
          creado_en,
          ...(p.opciones ? { opciones_encuesta: [...p.opciones], cierra_en: hace(-10) } : {}),
          ...(p.evento
            ? { evento_fecha: hace(-p.evento.en_dias, 360), evento_lugar: p.evento.lugar }
            : {}),
        },
        select: { id: true },
      });
      await puntosDeComunidad(tx, autor_id, publicacion_id, creado_en);
      hecho.publicaciones += 1;
      for (const [j, [autor, texto]] of (p.comentarios ?? []).entries()) {
        const cuando = hace(p.dias - 1, 35 * (j + 1));
        const comentario = await tx.comentario.create({
          data: { publicacion_id, autor_id: quien(autor), texto, creado_en: cuando },
          select: { id: true },
        });
        await puntosDeComunidad(tx, quien(autor), comentario.id, cuando);
        if (p.resuelta && j === 0) {
          await tx.publicacion.update({
            where: { id: publicacion_id },
            data: { resuelta: true, mejor_respuesta_id: comentario.id },
          });
        }
      }
      const participantes = [
        ...new Set(Array.from({ length: p.participan }, (_, k) => quien(k + i))),
      ].filter((id) => id !== autor_id);
      if (p.opciones) {
        const opciones = p.opciones.length;
        await tx.votoEncuesta.createMany({
          data: participantes.map((usuario_id, k) => ({
            publicacion_id,
            usuario_id,
            opcion: k % 3 === 2 ? 1 : (k % 2) * (opciones - 1),
          })),
        });
      }
      if (p.evento) {
        await tx.asistenciaEvento.createMany({
          data: participantes.slice(1).map((usuario_id) => ({ publicacion_id, usuario_id })),
        });
      }
      await tx.reaccion.createMany({
        data: participantes.map((usuario_id) => ({ publicacion_id, usuario_id })),
      });
    }
  }
  return hecho;
}
