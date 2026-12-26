import { listaPractica } from '@novit/reglas';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ConfiguracionPractica,
  FichaPractica,
  ListaPracticas,
  PracticaAbierta,
  ReportePracticas,
} from './api';
import { ContenidoPracticas } from './pantalla-practicas';

// T-170 (#621): registrar, resultados y configuración (RN-PRA-01 a RN-PRA-09; CP-PRA-01 a CP-PRA-10).

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

const FICHA: FichaPractica = {
  usuario_id: 'u1',
  nombre: 'Ana Torres',
  puesto: 'Mantenimiento',
  sede: 'Planta Lima',
  curso: { codigo: 'LOTO', titulo: 'Bloqueo y etiquetado' },
  estado: 'pendiente',
  hasta: '2027-01-24',
  fuera_de_plazo: false,
  vigente_hasta: null,
  registrada_en: null,
  no_registra: null,
};
const cifras = {
  total: 3,
  demostradas: 1,
  por_reforzar: 1,
  pendientes: 1,
  fuera_de_plazo: 1,
  demostrada_pct: 33,
};
const LISTA: ListaPracticas = {
  datos: [
    FICHA,
    {
      ...FICHA,
      usuario_id: 'u2',
      nombre: 'Pedro Salazar',
      no_registra: 'La práctica de un supervisor la registra el admin de empresa.',
    },
    {
      ...FICHA,
      usuario_id: 'u3',
      nombre: 'Rosa Medina',
      estado: 'demostrada',
      hasta: null,
      registrada_en: '2026-12-21T02:00:00Z',
    },
  ],
  total: 3,
  page: 1,
  por_pagina: 20,
  resumen: cifras,
  activa: true,
  cursos: [FICHA.curso],
  sedes: ['Planta Lima'],
};
const ABIERTA: PracticaAbierta = {
  ...FICHA,
  pasos: [...(listaPractica('LOTO')?.pasos ?? [])],
  ultima: null,
};
const REPORTE: ReportePracticas = {
  periodo_dias: 90,
  varias_empresas: false,
  cursos: [
    {
      ...cifras,
      curso: FICHA.curso,
      sedes: [{ ...cifras, empresa: 'Empresa Andina S.A.C.', sede: 'Planta Lima' }],
      mas_reforzado: {
        id: 'libera',
        titulo: 'Libera',
        detalle: 'Descarga la energía acumulada',
        veces: 6,
        de: 14,
      },
    },
  ],
};
const CONFIG: ConfiguracionPractica = {
  activa: true,
  cursos: ['LOTO'],
  plazo_dias: 30,
  quien_registra: 'supervisor_y_admin',
  repeticion_dias: 7,
  vigencia: 'certificado',
  avisar_correo: true,
  origen: 'aseguradora',
  general: false,
  actualizado_en: null,
  empresas_con_propia: 0,
  cursos_disponibles: [{ codigo: 'LOTO', titulo: 'Bloqueo y etiquetado', pasos: 6 }],
};

interface Pedido {
  metodo: string;
  cuerpo: Record<string, unknown>;
}

function api({ caidas = 0, lista = LISTA } = {}) {
  const pedidos: Pedido[] = [];
  let config = CONFIG;
  let fallan = caidas;
  const ok = (datos: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(datos), { status }));
  vi.stubGlobal('fetch', (url: string, o: RequestInit = {}) => {
    const metodo = o.method ?? 'GET';
    if (!url.includes('/practicas')) return ok({}, 401);
    if (metodo !== 'GET') {
      pedidos.push({
        metodo,
        cuerpo: typeof o.body === 'string' ? (JSON.parse(o.body) as Pedido['cuerpo']) : {},
      });
    }
    if (url.endsWith('/configuracion')) {
      if (metodo === 'PUT') {
        config = { ...config, ...pedidos.at(-1)?.cuerpo, origen: 'empresa' };
      }
      if (metodo === 'DELETE') config = CONFIG;
      return ok(config);
    }
    if (url.endsWith('/reporte')) return ok(REPORTE);
    if (url.endsWith('/practicas/u1/LOTO')) return ok(ABIERTA);
    if (metodo === 'POST') {
      if (fallan > 0) {
        fallan -= 1;
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      const pasos = pedidos.at(-1)?.cuerpo.pasos as { id: string; bien: boolean }[];
      const mal = pasos.filter((p) => !p.bien).map((p) => p.id);
      return ok(
        {
          id: 'p1',
          nombre: 'Ana Torres',
          resultado: mal.length === 0 ? 'demostrada' : 'por_reforzar',
          pasos: 6,
          reforzar: ABIERTA.pasos.filter((p) => mal.includes(p.id)).map((p) => p.titulo),
          vigente_hasta: null,
          proxima_en: mal.length === 0 ? null : '2027-01-02',
        },
        201,
      );
    }
    return ok(lista);
  });
  return pedidos;
}

const SUPERVISOR = ['reporte.ver', 'practica.registrar'];
const ADMIN = [...SUPERVISOR, 'empresa.configurar'];

beforeEach(() => {
  window.scrollTo = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const marcar = (paso: string, boton: string) => {
  fireEvent.click(
    within(screen.getByRole('group', { name: new RegExp(paso) })).getByRole('button', {
      name: boton,
    }),
  );
};
const abrir = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Ana Torres/ }));
  await screen.findByRole('group', { name: /1\. Se prepara/ });
};
const PASOS = ['Se prepara', 'Apaga', 'Aísla', 'Bloquea', 'Libera', 'Verifica'];

describe('Prácticas · registrar (T-170 #621)', () => {
  it('RN-PRA-05: el supervisor ve su sede, lo que falta primero, y no puede abrir la suya', async () => {
    api();
    render(<ContenidoPracticas permisos={SUPERVISOR} />);
    expect(await screen.findByText('Tu sede: Planta Lima')).toBeTruthy();
    expect(screen.getByText('2 por demostrar en Bloqueo y etiquetado')).toBeTruthy();
    expect(screen.getByText('Vence el 24/01')).toBeTruthy();
    // 21/12 02:00 UTC es 20/12 en Lima.
    expect(screen.getByText('Demostrada el 20/12')).toBeTruthy();
    const pedro = screen.getByRole('button', { name: /Pedro Salazar/ });
    expect(pedro.hasAttribute('disabled')).toBe(true);
    expect(pedro.textContent).toContain('la registra el admin de empresa');
    expect(screen.queryByRole('tab', { name: 'Configuración' })).toBeNull();
    expect(screen.getByText(/no autoriza a operar equipos/)).toBeTruthy();
  });

  it('CP-PRA-01: con los seis pasos marcados guarda y felicita', async () => {
    const pedidos = api();
    render(<ContenidoPracticas permisos={SUPERVISOR} />);
    await abrir();
    expect(screen.getByRole('button', { name: 'Faltan 6 pasos' }).hasAttribute('disabled')).toBe(
      true,
    );
    for (const p of PASOS.slice(1)) marcar(p, 'Lo hizo bien');
    expect(screen.getByRole('button', { name: 'Falta 1 paso' })).toBeTruthy();
    marcar('Se prepara', 'Lo hizo bien');
    expect(screen.queryByLabelText(/¿Qué debe mejorar\?/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar práctica' }));
    expect(await screen.findByText('Ana Torres demostró la tarea')).toBeTruthy();
    expect(screen.getByText(/Los 6 pasos, bien hechos/)).toBeTruthy();
    expect(pedidos[0]?.cuerpo).toMatchObject({ usuario_id: 'u1', curso: 'LOTO' });
    expect(pedidos[0]?.cuerpo).not.toHaveProperty('nota');
    fireEvent.click(screen.getByRole('button', { name: 'Ver a los demás' }));
    expect(await screen.findByText('Tu sede: Planta Lima')).toBeTruthy();
  });

  it('CP-PRA-02 y CP-PRA-03: paso crítico, nota, y sin conexión no se pierde lo marcado', async () => {
    const pedidos = api({ caidas: 1 });
    render(<ContenidoPracticas permisos={SUPERVISOR} />);
    await abrir();
    marcar('Se prepara', 'A reforzar');
    expect(screen.queryByText('Detén la tarea.')).toBeNull();
    marcar('Se prepara', 'Lo hizo bien');
    marcar('Libera', 'A reforzar');
    expect(screen.getByText('Detén la tarea.')).toBeTruthy();
    for (const p of PASOS.slice(1)) if (p !== 'Libera') marcar(p, 'Lo hizo bien');
    fireEvent.change(screen.getByLabelText(/¿Qué debe mejorar\?/), {
      target: { value: 'Descarga la presión.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar práctica' }));
    expect(await screen.findByText(/Lo que marcaste sigue aquí/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar práctica' }));
    expect(await screen.findByText('Ana Torres debe reforzar')).toBeTruthy();
    expect(screen.getByText(/La próxima práctica es el 02\/01/)).toBeTruthy();
    expect(pedidos).toHaveLength(2);
    // La misma clave: la API no guarda dos.
    expect(pedidos[1]).toEqual(pedidos[0]);
    expect(pedidos[1]?.cuerpo.nota).toBe('Descarga la presión.');
  });

  it('sin prácticas o desactivadas lo dice', async () => {
    api({
      lista: { ...LISTA, datos: [], total: 0, resumen: { ...cifras, total: 0 }, activa: false },
    });
    render(<ContenidoPracticas permisos={SUPERVISOR} />);
    expect(await screen.findByText('Las prácticas están desactivadas en tu empresa.')).toBeTruthy();
  });
});

describe('Prácticas · resultados y configuración (T-170 #621)', () => {
  it('CP-PRA-10: barras por sede y el paso que más se refuerza', async () => {
    api();
    render(<ContenidoPracticas permisos={['reporte.ver']} />);
    expect(
      await screen.findByRole('img', { name: '1 demostradas, 1 por reforzar y 1 pendientes' }),
    ).toBeTruthy();
    expect(screen.getByText('33 % demostrada')).toBeTruthy();
    expect(screen.getByText(/en 6 de 14 prácticas por reforzar/)).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Registrar' })).toBeNull();
  });

  it('CP-PRA-08 y CP-PRA-09: la empresa ajusta la suya y vuelve a la general', async () => {
    const pedidos = api();
    render(<ContenidoPracticas permisos={ADMIN} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Configuración' }));
    expect(await screen.findByText('Tu empresa sigue la configuración general.')).toBeTruthy();
    const elegir = (grupo: string, opcion: string) => {
      fireEvent.click(
        within(screen.getByRole('group', { name: grupo })).getByRole('button', { name: opcion }),
      );
    };
    elegir('Plazo para demostrar', '15 días');
    elegir('Quién la registra', 'Solo supervisor');
    elegir('Repetición si queda por reforzar', '3 días');
    elegir('Cuánto vale demostrada', '6 meses');
    const loto = screen.getByRole('checkbox', { name: /Bloqueo y etiquetado/ });
    fireEvent.click(loto);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(screen.getByText('Elige al menos un curso.')).toBeTruthy();
    expect(pedidos).toHaveLength(0);
    fireEvent.click(loto);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Tu empresa tiene su propia configuración.')).toBeTruthy();
    expect(pedidos[0]).toMatchObject({
      metodo: 'PUT',
      cuerpo: {
        plazo_dias: 15,
        quien_registra: 'supervisor',
        repeticion_dias: 3,
        vigencia: 'seis_meses',
        cursos: ['LOTO'],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Usar la general' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Usar la general' }),
    );
    expect(await screen.findByText('Tu empresa sigue la configuración general.')).toBeTruthy();
    expect(pedidos[1]?.metodo).toBe('DELETE');
  });
});
