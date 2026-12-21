import {
  Alerta,
  BarraProgreso,
  Boton,
  CabeceraBloque,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Casilla,
  CuadriculaIndicadores,
  Etiqueta,
  Indicador,
  MarcoPortal,
  menusPorPortal,
  Pestanas,
  Silueta,
  TablaAdaptable,
  Tarjeta,
  Vacio,
  type Portal,
} from '@novit/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';

/**
 * Vitrina de los componentes de @novit/ui con el marco de cada portal (T-09, #56).
 * Sirve para revisar la marca, el teclado y los 360 px. Responde 404 cuando el servidor corre con
 * APP_ENTORNO=produccion (se evalúa en cada petición).
 * Muestra el menú completo de cada portal: el filtro por permisos llega con GET /me.
 */
const portales: Record<Portal, { titulo: string; usuario: { nombre: string; detalle: string } }> = {
  trabajador: {
    titulo: 'Inicio',
    usuario: { nombre: 'Carlos Ramos', detalle: 'Operario de planta' },
  },
  admin: {
    titulo: 'Tablero de control',
    usuario: { nombre: 'María Fuentes', detalle: 'Administradora del portal' },
  },
  consola: {
    titulo: 'Clientes',
    usuario: { nombre: 'Soporte NOVIT', detalle: 'Superadministrador' },
  },
};

const empresa = { razon_social: 'Empresa Andina S.A.C.', nombre_portal: null, logo_url: null };

export const metadata: Metadata = {
  title: 'Vitrina de componentes · Escuela de Prevención',
  robots: { index: false, follow: false },
};

function esPortal(valor: string): valor is Portal {
  return Object.hasOwn(portales, valor);
}

export default async function Vitrina({ params }: { params: Promise<{ portal: string }> }) {
  // Se decide en cada petición, no al compilar: un build hecho sin APP_ENTORNO y arrancado
  // con APP_ENTORNO=produccion también responde 404.
  await connection();
  const { portal } = await params;
  if (process.env.APP_ENTORNO === 'produccion' || !esPortal(portal)) notFound();
  const { titulo, usuario } = portales[portal];
  const opciones = menusPorPortal[portal];

  return (
    <MarcoPortal
      portal={portal}
      opciones={opciones}
      rutaActual={opciones[0]?.ruta ?? '/'}
      titulo={titulo}
      usuario={usuario}
      empresa={portal === 'consola' ? null : empresa}
    >
      <div className="vitrina">
        <Alerta tono="info" titulo="Vitrina de componentes">
          Datos de ejemplo de Empresa Andina S.A.C. para revisar la marca FeSeguros.
        </Alerta>

        {/* Piezas comunes de la renovación visual (T-92 #470). */}
        <CuadriculaIndicadores destacado>
          <Indicador
            etiqueta="Cumplimiento"
            valor="Meta 80 %"
            pie="Cursos obligatorios aprobados y vigentes"
            anillo={{ valor: 78, etiqueta: 'Cumplimiento' }}
          />
          <Indicador
            etiqueta="Al día"
            icono="check"
            tono="exito"
            valor={
              <>
                48 <small>de 62 activos</small>
              </>
            }
            extra={<BarraProgreso valor={77} etiqueta="Al día" tono="exito" mostrarValor={false} />}
          />
          <Indicador
            etiqueta="Por vencer"
            icono="reloj"
            tono="advertencia"
            valor="7"
            pie="Certificados en los próximos 30 días"
          />
          <Indicador
            etiqueta="Vencidos"
            icono="alerta"
            tono="error"
            valor="3"
            pie="Requieren acción"
          />
        </CuadriculaIndicadores>

        <Alerta tono="advertencia" titulo="Trabajos en altura" accion={<Boton>Recertificar</Boton>}>
          Vence el 01/01/2027
        </Alerta>

        <Tarjeta
          titulo="Cursos críticos"
          variante="panel"
          accion={<a href="#contenido">Ver reporte</a>}
        >
          <TablaAdaptable titulo="Cursos críticos" ocultarTitulo>
            <thead>
              <tr>
                <th scope="col">Curso</th>
                <th scope="col">Avance</th>
                <th scope="col">Pendientes</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-columna="Curso">Trabajos en altura</td>
                <td data-columna="Avance">48 %</td>
                <td data-columna="Pendientes">14</td>
                <td data-columna="Estado">
                  <Etiqueta tono="error">Vencido</Etiqueta>
                </td>
              </tr>
              <tr>
                <td data-columna="Curso">Uso correcto del EPP</td>
                <td data-columna="Avance">72 %</td>
                <td data-columna="Pendientes">6</td>
                <td data-columna="Estado">
                  <Etiqueta tono="advertencia">Por vencer</Etiqueta>
                </td>
              </tr>
            </tbody>
          </TablaAdaptable>
        </Tarjeta>

        <section>
          <CabeceraBloque titulo="Esperas y vacíos" />
          <div className="vitrina__fila">
            <Cargando texto="Cargando cursos…">
              <Silueta forma="tarjeta" ancho={220} />
              <Silueta lineas={2} ancho={220} />
            </Cargando>
            <Vacio
              texto="Aún no tienes certificados."
              accion={<Boton variante="secundario">Ver catálogo</Boton>}
            />
          </div>
        </section>

        <Tarjeta titulo="Continúa aprendiendo">
          <p>Uso correcto de EPP</p>
          <BarraProgreso valor={45} etiqueta="Avance de Uso correcto de EPP" />
          <BarraProgreso valor={30} etiqueta="Avance de Primeros auxilios" tono="advertencia" />
          <BarraProgreso valor={78} etiqueta="Activación" meta={80} etiquetaMeta="Meta 80 %" />
          <div className="vitrina__fila">
            <Etiqueta tono="info">En progreso</Etiqueta>
            <Etiqueta tono="exito">Vigente</Etiqueta>
            <Etiqueta tono="advertencia">Por vencer</Etiqueta>
            <Etiqueta tono="error">Vencido</Etiqueta>
            <Etiqueta>No iniciado</Etiqueta>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Mis cursos">
          <Pestanas
            etiqueta="Estado de los cursos"
            variante="pildora"
            pestanas={[
              { id: 'todos', etiqueta: 'Todos · 6', contenido: <p>Seis cursos matriculados.</p> },
              {
                id: 'progreso',
                etiqueta: 'En progreso · 2',
                contenido: <p>Dos cursos en progreso.</p>,
              },
              {
                id: 'completados',
                etiqueta: 'Completados · 3',
                contenido: <p>Tres cursos completados.</p>,
              },
            ]}
          />
        </Tarjeta>

        <Tarjeta titulo="Formulario de ejemplo">
          <form className="vitrina__formulario" action="#">
            <CampoSeleccion
              etiqueta="Tipo de documento"
              name="tipo_documento"
              defaultValue="dni"
              opciones={[
                { valor: 'dni', etiqueta: 'DNI' },
                { valor: 'ce', etiqueta: 'Carné de extranjería' },
                { valor: 'pasaporte', etiqueta: 'Pasaporte' },
              ]}
            />
            <CampoTexto
              etiqueta="Número de documento"
              name="numero_documento"
              inputMode="numeric"
              autoComplete="off"
              ayuda="El DNI tiene 8 dígitos."
              required
            />
            <CampoTexto
              etiqueta="Correo"
              name="correo"
              type="email"
              error="Ingresa un correo válido."
              defaultValue="carlos.ramos@"
            />
            <Casilla etiqueta="Recordar sesión" name="recordar" />
            <div className="vitrina__fila">
              <Boton type="submit">Ingresar</Boton>
              <Boton variante="secundario">Cancelar</Boton>
              <Boton variante="texto">¿Olvidaste tu contraseña?</Boton>
            </div>
          </form>
        </Tarjeta>
      </div>
    </MarcoPortal>
  );
}
