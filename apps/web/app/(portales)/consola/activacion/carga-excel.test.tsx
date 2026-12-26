import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CargaExcel } from './carga-excel';
import type { CargaPlanilla, RevisionPlanilla } from './carga-planilla';

// RN-INT-21 (T-167 #614): «Cargar por Excel» en tres pasos. La lectura del Excel y los permisos se
// prueban en la API; aquí, que nada se envía antes de confirmar y que los mensajes son claros.

const revision: RevisionPlanilla = {
  cliente: {
    ruc: '20512345671',
    razon_social: 'Constructora Prueba S.A.C.',
    rubro: 'construccion',
    nuevo: true,
    poliza: {
      numero: 'SCTR-1',
      vigencia_desde: '2027-01-01',
      vigencia_hasta: '2027-12-31',
      nueva: true,
      vencida: false,
    },
    admin: 'se_invita',
    admin_correo: 'maria@example.com',
  },
  usuarios: { total: 3, nuevos: 2, actualizados: 0, con_error: 1, con_aviso: 0, invitaciones: 1 },
  errores: [{ fila: 4, nro_documento: '123', mensaje: 'El DNI debe tener 8 dígitos.' }],
  avisos: [],
  puede_confirmar: true,
  motivo: null,
};
const carga: CargaPlanilla = {
  id: 'c1',
  estado: 'terminada',
  empresa_id: 'e1',
  razon_social: 'Constructora Prueba S.A.C.',
  cliente_nuevo: true,
  admin_mensaje: null,
  total: 3,
  procesados: 3,
  nuevos: 2,
  actualizados: 0,
  con_error: 1,
  con_aviso: 0,
  url_errores: '/v1/archivos/errores.xlsx',
};

const json = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json' },
  });

function api(rutas: Record<string, () => Response>) {
  const espia = vi.fn((url: string, _opciones?: RequestInit) => {
    const ruta = Object.keys(rutas).find((r) => url.endsWith(r));
    return Promise.resolve(ruta ? (rutas[ruta] as () => Response)() : json(404, {}));
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}
const llamadas = (espia: ReturnType<typeof api>, fin: string) =>
  espia.mock.calls.filter(([url]) => url.endsWith(fin));

function abrir(eligeAseguradora = false) {
  const alTerminar = vi.fn(() => Promise.resolve());
  render(
    <CargaExcel eligeAseguradora={eligeAseguradora} alCerrar={vi.fn()} alTerminar={alTerminar} />,
  );
  return alTerminar;
}
function elegir() {
  fireEvent.change(screen.getByLabelText('Archivo de Excel lleno (.xlsx)'), {
    target: { files: [new File(['x'], 'planilla.xlsx')] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Revisar archivo' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RN-INT-21 · Cargar por Excel', () => {
  it('CP-EMI-25: ofrece la plantilla vacía y el ejemplo lleno junto al paso 1', () => {
    api({});
    abrir();
    const destino = (nombre: string) =>
      screen.getByRole('link', { name: nombre }).getAttribute('href');
    expect(destino('Descargar plantilla')).toBe('/plantillas/plantilla-cliente-y-usuarios.xlsx');
    expect(destino('Descargar ejemplo lleno')).toBe('/plantillas/ejemplo-cliente-y-usuarios.xlsx');
  });

  it('CP-EMI-22: revisa, avisa a quién se escribe y solo carga al confirmar', async () => {
    const espia = api({
      '/planilla-excel/revision': () => json(200, revision),
      '/planilla-excel': () => json(202, carga),
    });
    const alTerminar = abrir();
    elegir();
    expect(await screen.findByText('Todavía no se guardó nada. Revisa los datos y confirma.'));
    expect(screen.getByText('01/01/2027 al 31/12/2027')).toBeTruthy();
    expect(screen.getByText('Construcción')).toBeTruthy();
    const aviso = screen.getByText('Al confirmar se envían correos').closest('[role=status]');
    expect(
      within(aviso as HTMLElement)
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual([
      'El admin (maria@example.com) recibirá un correo de invitación y el Kit de arranque.',
      '1 usuario nuevo con correo recibirá su invitación.',
    ]);
    expect(screen.getByText('El DNI debe tener 8 dígitos.')).toBeTruthy();
    expect(llamadas(espia, '/planilla-excel')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y cargar' }));
    expect(await screen.findByText('Constructora Prueba S.A.C.: cliente creado')).toBeTruthy();
    const errores = screen.getByRole('link', { name: 'Descargar Excel de errores' });
    expect(errores.getAttribute('href')).toBe('/v1/archivos/errores.xlsx');
    const enviado = llamadas(espia, '/planilla-excel')[0]?.[1]?.body as FormData;
    expect(enviado.get('confirmacion_id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(enviado.get('archivo')).toBeInstanceOf(File);
    await waitFor(() => {
      expect(alTerminar).toHaveBeenCalledOnce();
    });
  });

  it('CP-EMI-25: el ejemplo se revisa, pero no se puede confirmar ni anuncia correos', async () => {
    const motivo = 'Este es el archivo de ejemplo.';
    api({
      '/planilla-excel/revision': () => json(200, { ...revision, puede_confirmar: false, motivo }),
    });
    abrir();
    elegir();
    expect(await screen.findByText(motivo)).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Confirmar y cargar' }).disabled,
    ).toBe(true);
    expect(screen.queryByText('Al confirmar se envían correos')).toBeNull();
  });

  it('CP-EMI-25: muestra todos los datos del cliente por corregir y sigue en el paso 1', async () => {
    api({
      '/planilla-excel/revision': () =>
        json(422, {
          error: {
            codigo: 'VALIDACION',
            mensaje: 'Revisa los datos.',
            fields: [
              { campo: 'archivo', mensaje: 'El RUC no es válido.' },
              { campo: 'archivo', mensaje: 'Elige el rubro.' },
            ],
          },
        }),
    });
    abrir();
    elegir();
    expect(await screen.findByText('El RUC no es válido.')).toBeTruthy();
    expect(screen.getByText('Elige el rubro.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Revisar archivo' })).toBeTruthy();
  });

  it('CP-EMI-24: el superadmin elige la aseguradora solo si hay más de una', async () => {
    const espia = api({
      '/empresas': () =>
        json(200, {
          aseguradoras: [
            { id: 'a1', razon_social: 'FeSeguros' },
            { id: 'a2', razon_social: 'Otra' },
          ],
        }),
      '/planilla-excel/revision': () => json(200, revision),
    });
    abrir(true);
    const selector = await screen.findByLabelText('Aseguradora');
    elegir();
    expect(await screen.findByText('Elige la aseguradora.')).toBeTruthy();
    expect(llamadas(espia, '/revision')).toHaveLength(0);
    fireEvent.change(selector, { target: { value: 'a2' } });
    elegir();
    await screen.findByRole('button', { name: 'Confirmar y cargar' });
    const enviado = llamadas(espia, '/revision')[0]?.[1]?.body as FormData;
    expect(enviado.get('aseguradora_id')).toBe('a2');
  });
});
