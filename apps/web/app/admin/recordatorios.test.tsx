import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccionesPortal, Perfil } from '../../components/portal-con-sesion';
import type { CertificadoAdmin, ListaCertificados } from './certificados/api';
import { PantallaCertificadosAdmin } from './certificados/pantalla-certificados';
import { enviarRecordatorios, preguntaRecordatorio, tituloRecordatorio } from './recordatorios';
import type { ReporteAvance, TrabajadorReporte } from './reportes/api';
import { PantallaReportes } from './reportes/pantalla-reportes';
import { ListaUsuariosAdmin } from './usuarios/lista-usuarios';

/**
 * T-79 (#434; P-178 #433 punto 1; P-180 #443): recordatorio manual (RN-NOT-07) con una API falsa.
 * «Enviar recordatorio» en Usuarios, «Recordar a todos» y 💬 en Reportes y «Recordar a los
 * pendientes» en Certificados: piden confirmación, llaman a POST /recordatorios con las personas que
 * corresponden y muestran a quién no se envió. Sin automatizacion.gestionar no hay botones
 * (CP-NOT-17).
 */

const perfil = vi.hoisted(() => ({ actual: null as Perfil | null }));

vi.mock('../../components/portal-con-sesion', () => ({
  PortalConSesion: ({ children }: { children: (p: Perfil, a: AccionesPortal) => ReactNode }) => {
    if (perfil.actual === null) throw new Error('Falta el perfil de la prueba.');
    return (
      <>
        {children(perfil.actual, {
          actualizarEmpresa: () => undefined,
          cerrarSesion: () => undefined,
          actualizarFoto: () => undefined,
        })}
      </>
    );
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  perfil.actual = null;
});

const base = {
  nombres: 'María',
  apellido_paterno: 'Torres',
  portal: 'admin' as const,
  debe_cambiar_password: false,
  empresa: null,
};
const adminEmpresa: Perfil = {
  ...base,
  id: 'admin',
  roles: ['admin_empresa'],
  permisos: ['reporte.ver', 'certificado.ver', 'automatizacion.gestionar'],
};
const supervisor: Perfil = {
  ...base,
  id: 'sup',
  roles: ['supervisor'],
  permisos: ['reporte.ver'],
};

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

interface Llamada {
  url: string;
  metodo: string;
  cuerpo: unknown;
}

/** API falsa: `manejador` responde por URL; registra cada llamada. */
function api(manejador: (l: Llamada) => Response | undefined): Llamada[] {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((entrada: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
      const l: Llamada = {
        url,
        metodo: init?.method ?? 'GET',
        cuerpo: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      };
      llamadas.push(l);
      return Promise.resolve(manejador(l) ?? json(404, { error: { mensaje: 'No existe.' } }));
    }),
  );
  return llamadas;
}

const recordatorios = (ls: Llamada[]) =>
  ls.filter((l) => l.url === '/v1/recordatorios' && l.metodo === 'POST');

const respuesta = (enviados: number, omitidos: unknown[] = [], en_espera = false) =>
  json(202, { enviados, omitidos, en_espera });

describe('RN-NOT-07 · textos y tandas del recordatorio', () => {
  it('pregunta y resultado en singular y plural, con la espera de la noche (RN-NOT-02)', () => {
    expect(preguntaRecordatorio(1)).toBe(
      '¿Enviar un recordatorio a 1 trabajador? Les recordará completar sus cursos pendientes.',
    );
    expect(preguntaRecordatorio(3, [' atrasado o vencido', ' atrasados o vencidos'])).toBe(
      '¿Enviar un recordatorio a 3 trabajadores atrasados o vencidos? Les recordará completar sus cursos pendientes.',
    );
    expect(tituloRecordatorio({ enviados: 1, omitidos: [], en_espera: false })).toBe(
      'Enviamos el recordatorio a 1 trabajador.',
    );
    expect(tituloRecordatorio({ enviados: 1200, omitidos: [], en_espera: true })).toBe(
      'Enviamos el recordatorio a 1,200 trabajadores. Saldrá a las 07:00 (hora de Lima).',
    );
    expect(tituloRecordatorio({ enviados: 0, omitidos: [], en_espera: false })).toBe(
      'No se envió ningún recordatorio.',
    );
  });

  it('más de 500 personas van en tandas de 500 y los resultados se suman', async () => {
    const llamadas = api((l) =>
      l.url === '/v1/recordatorios'
        ? respuesta((l.cuerpo as { usuario_ids: string[] }).usuario_ids.length)
        : undefined,
    );
    const ids = Array.from({ length: 1001 }, (_, i) => `u${String(i)}`);
    const r = await enviarRecordatorios([...ids, 'u0']);
    expect(r.enviados).toBe(1001);
    expect(
      recordatorios(llamadas).map(
        (l) => (l.cuerpo as { usuario_ids: string[] }).usuario_ids.length,
      ),
    ).toEqual([500, 500, 1]);
  });
});

// ── Usuarios ────────────────────────────────────────────────────────────────

const usuario = (id: string, nombres: string, estado = 'activo') => ({
  id,
  empresa_id: 'e1',
  tipo_documento: 'dni',
  nro_documento: `4${id.padStart(7, '0')}`,
  nombres,
  apellido_paterno: 'Quispe',
  apellido_materno: null,
  email: null,
  celular: null,
  estado,
  origen: 'manual',
  acepta_whatsapp: false,
  sede: null,
  area: null,
  puesto: null,
  roles: [{ clave: 'trabajador', sede_id: null, aprueba_activacion: false }],
  ultimo_acceso: null,
  avance_pct: null,
  creado_en: '2026-12-01T15:00:00Z',
  puede_reenviar_invitacion: false,
});

describe('CP-NOT-18 · «Enviar recordatorio» en la selección de Usuarios', () => {
  it('envía a los elegidos tras confirmar y muestra a quién no se envió y por qué', async () => {
    const llamadas = api((l) => {
      if (l.url.startsWith('/v1/usuarios?')) {
        return json(200, {
          datos: [usuario('a1', 'Juan'), usuario('a2', 'Norma', 'pre_matriculado')],
          total: 2,
          page: 1,
          por_pagina: 20,
        });
      }
      if (l.url === '/v1/recordatorios') {
        return respuesta(1, [
          { usuario_id: 'a2', nombre: 'Norma Quispe', motivo: 'Aún no activa su cuenta.' },
        ]);
      }
      return undefined;
    });
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar />);
    fireEvent.click(await screen.findByLabelText('Seleccionar a Juan Quispe'));
    fireEvent.click(screen.getByLabelText('Seleccionar a Norma Quispe'));
    const barra = screen.getByRole('region', { name: 'Usuarios seleccionados' });
    fireEvent.click(within(barra).getByRole('button', { name: 'Enviar recordatorio' }));

    await screen.findByText('Enviamos el recordatorio a 1 trabajador.');
    expect(confirmar).toHaveBeenCalledWith(
      '¿Enviar un recordatorio a 2 trabajadores? Les recordará completar sus cursos pendientes.',
    );
    expect(recordatorios(llamadas).map((l) => l.cuerpo)).toEqual([{ usuario_ids: ['a1', 'a2'] }]);
    expect(screen.getByText('Norma Quispe: Aún no activa su cuenta.')).toBeTruthy();
    // La selección se vacía después de enviar.
    expect(screen.queryByRole('region', { name: 'Usuarios seleccionados' })).toBeNull();
  });

  it('sin confirmar no envía nada', async () => {
    const llamadas = api((l) =>
      l.url.startsWith('/v1/usuarios?')
        ? json(200, { datos: [usuario('a1', 'Juan')], total: 1, page: 1, por_pagina: 20 })
        : undefined,
    );
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<ListaUsuariosAdmin sedes={[]} areas={[]} puestos={[]} puedeGestionar />);
    fireEvent.click(await screen.findByLabelText('Seleccionar a Juan Quispe'));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar recordatorio' }));
    await waitFor(() => {
      expect(confirmar).toHaveBeenCalled();
    });
    expect(recordatorios(llamadas)).toEqual([]);
  });
});

// ── Reportes ────────────────────────────────────────────────────────────────

const trabajador = (
  usuario_id: string,
  nombre: string,
  codigo: 'al_dia' | 'atrasado' | 'vencido',
  sede = 'Planta Lima',
): TrabajadorReporte => ({
  usuario_id,
  nombre,
  nro_documento: '40000000',
  cargo: 'Soldador',
  sede,
  area: null,
  empresa: null,
  avance: { asignados: 4, cumplen: codigo === 'al_dia' ? 4 : 2, porcentaje: 50 },
  por_vencer: 0,
  nota_promedio: 15,
  estado: {
    codigo,
    etiqueta: { al_dia: 'Al día', atrasado: 'Atrasado', vencido: 'Vencido' }[codigo],
  },
});

const reporte = (trabajadores: TrabajadorReporte[]): ReporteAvance => ({
  emitido_en: '2026-12-17T15:00:00Z',
  fecha_corte: '2026-12-17',
  periodo: { desde: '2026-12-01', hasta: '2026-12-17' },
  alcance: 'empresa',
  empresa: { id: 'e1', razon_social: 'Constructora Andina S.A.C.', ruc: '20512345671' },
  indicadores: {
    cumplimiento: { asignados: 10, cumplen: 6, porcentaje: 60 },
    trabajadores: { trabajadores: 3, al_dia: 1 },
    con_cursos_vencidos: 1,
    vencimientos: { vencidos: 1, por_vencer: 0 },
    horas: { total: 10, por_trabajador: 3 },
    nota_promedio: 15,
    cursos_activos: { total: 4, obligatorios: 2 },
    certificados_vigentes: 5,
  },
  por_area: [],
  por_sede: [],
  cursos_criticos: [],
  trabajadores,
});

function apiReportes(manejar: (l: Llamada) => Response | undefined = () => undefined) {
  return api((l) => {
    if (l.url.startsWith('/v1/reportes/avance')) {
      return json(
        200,
        reporte([
          trabajador('t1', 'Rosa Mamani', 'al_dia'),
          trabajador('t2', 'Juan Pérez', 'atrasado'),
          trabajador('t3', 'Pedro Soto', 'vencido', 'Planta Arequipa'),
        ]),
      );
    }
    if (l.url.startsWith('/v1/reportes/programados')) return json(200, { datos: [] });
    return manejar(l);
  });
}

describe('CP-NOT-18 · «Recordar a todos» y 💬 en Reportes', () => {
  it('«Recordar a todos» envía solo a los atrasados o vencidos de la lista filtrada', async () => {
    perfil.actual = adminEmpresa;
    const llamadas = apiReportes((l) => (l.url === '/v1/recordatorios' ? respuesta(2) : undefined));
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<PantallaReportes />);
    fireEvent.click(await screen.findByRole('button', { name: 'Recordar a todos' }));
    await screen.findByText('Enviamos el recordatorio a 2 trabajadores.');
    expect(confirmar).toHaveBeenCalledWith(
      '¿Enviar un recordatorio a 2 trabajadores atrasados o vencidos? Les recordará completar sus cursos pendientes.',
    );
    expect(recordatorios(llamadas).map((l) => l.cuerpo)).toEqual([{ usuario_ids: ['t2', 't3'] }]);

    // Con el filtro de sede, solo los de esa sede.
    fireEvent.change(screen.getByLabelText('Sede'), { target: { value: 'Planta Arequipa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recordar a todos' }));
    await waitFor(() => {
      expect(recordatorios(llamadas)).toHaveLength(2);
    });
    expect(recordatorios(llamadas)[1]?.cuerpo).toEqual({ usuario_ids: ['t3'] });
    expect(confirmar).toHaveBeenLastCalledWith(
      '¿Enviar un recordatorio a 1 trabajador atrasado o vencido? Les recordará completar sus cursos pendientes.',
    );
  });

  it('sin atrasados ni vencidos lo dice y no llama a la API', async () => {
    perfil.actual = adminEmpresa;
    const llamadas = apiReportes();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<PantallaReportes />);
    fireEvent.change(await screen.findByLabelText('Estado'), { target: { value: 'al_dia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recordar a todos' }));
    expect(
      await screen.findByText('No hay trabajadores atrasados o vencidos con estos filtros.'),
    ).toBeTruthy();
    expect(recordatorios(llamadas)).toEqual([]);
  });

  it('💬 envía a un trabajador y muestra el motivo si ya recibió uno hoy', async () => {
    perfil.actual = adminEmpresa;
    const llamadas = apiReportes((l) =>
      l.url === '/v1/recordatorios'
        ? respuesta(0, [
            { usuario_id: 't1', nombre: 'Rosa Mamani', motivo: 'Ya recibió un recordatorio hoy.' },
          ])
        : undefined,
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<PantallaReportes />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Enviar recordatorio a Rosa Mamani' }),
    );
    await screen.findByText('No se envió ningún recordatorio.');
    expect(screen.getByText('Rosa Mamani: Ya recibió un recordatorio hoy.')).toBeTruthy();
    expect(recordatorios(llamadas).map((l) => l.cuerpo)).toEqual([{ usuario_ids: ['t1'] }]);
  });

  it('CP-NOT-17: el supervisor no ve «Recordar a todos» ni 💬', async () => {
    perfil.actual = supervisor;
    apiReportes();
    render(<PantallaReportes />);
    await screen.findByText('Rosa Mamani');
    expect(screen.queryByRole('button', { name: 'Recordar a todos' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Enviar recordatorio a/ })).toBeNull();
  });
});

// ── Certificados ────────────────────────────────────────────────────────────

function cert(
  id: string,
  trabajador: string,
  estado: CertificadoAdmin['estado']['codigo'],
): CertificadoAdmin {
  return {
    id,
    codigo: `FS-${id}`,
    estado: { codigo: estado, etiqueta: estado },
    trabajador: {
      id: trabajador,
      nombre: `Persona ${trabajador}`,
      tipo_documento: 'dni',
      nro_documento: '4',
    },
    sede: null,
    empresa: { id: 'e1', nombre: 'Constructora Andina S.A.C.' },
    curso: { id: 'c1', codigo: 'SST', titulo: 'Seguridad y Salud en el Trabajo' },
    nota: 16,
    emitido_en: '2026-01-10',
    vence_en: '2027-01-10',
    descargable: true,
    enlace_verificacion: `/verificar/FS-${id}`,
  };
}

const lista = (datos: CertificadoAdmin[], page = 1, total = datos.length): ListaCertificados => ({
  datos,
  total,
  page,
  por_pagina: 50,
  estados: [{ estado: 'todos', etiqueta: 'Todos', cantidad: total }],
  cursos: [{ id: 'c1', nombre: 'Seguridad y Salud en el Trabajo' }],
  sedes: [],
});

describe('CP-NOT-18 · «Recordar a los pendientes» en Certificados', () => {
  it('reúne a los trabajadores por vencer y vencidos con los filtros, de todas las páginas', async () => {
    perfil.actual = adminEmpresa;
    const pagina1 = Array.from({ length: 50 }, (_, i) =>
      cert(`p${String(i)}`, `u${String(i)}`, 'por_vencer'),
    );
    const llamadas = api((l) => {
      if (l.url.startsWith('/v1/certificados?')) {
        const p = new URL(l.url, 'http://x').searchParams;
        if (p.get('estado') === 'por_vencer') {
          return json(
            200,
            p.get('page') === '1'
              ? lista(pagina1, 1, 51)
              : lista([cert('p50', 'u50', 'por_vencer')], 2, 51),
          );
        }
        // u0 también tiene un vencido: cuenta una sola vez.
        if (p.get('estado') === 'vencido') return json(200, lista([cert('v1', 'u0', 'vencido')]));
        return json(200, lista([cert('x', 'u99', 'vigente')]));
      }
      if (l.url === '/v1/recordatorios') return respuesta(51);
      return undefined;
    });
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<PantallaCertificadosAdmin />);
    // Espera la lista: el filtro de curso tiene sus opciones después de cargarla.
    await screen.findByText('Persona u99');
    fireEvent.change(screen.getByLabelText('Curso'), { target: { value: 'c1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recordar a los pendientes' }));
    await screen.findByText('Enviamos el recordatorio a 51 trabajadores.');
    expect(confirmar).toHaveBeenCalledWith(
      '¿Enviar un recordatorio a 51 trabajadores con certificados por vencer o vencidos? Les recordará completar sus cursos pendientes.',
    );
    const pedidos = llamadas
      .filter((l) => l.url.includes('estado='))
      .map((l) => new URL(l.url, 'http://x').searchParams);
    expect(pedidos.every((p) => p.get('curso_id') === 'c1')).toBe(true);
    const ids = (recordatorios(llamadas)[0]?.cuerpo as { usuario_ids: string[] }).usuario_ids;
    expect(ids).toHaveLength(51);
    expect(new Set(ids).size).toBe(51);
    expect(ids).not.toContain('u99');
  });

  it('CP-NOT-17: sin automatizacion.gestionar no hay botón', async () => {
    perfil.actual = { ...adminEmpresa, permisos: ['certificado.ver'] };
    api((l) =>
      l.url.startsWith('/v1/certificados?')
        ? json(200, lista([cert('x', 'u1', 'vencido')]))
        : undefined,
    );
    render(<PantallaCertificadosAdmin />);
    await screen.findByText('Persona u1');
    expect(screen.queryByRole('button', { name: 'Recordar a los pendientes' })).toBeNull();
  });
});
