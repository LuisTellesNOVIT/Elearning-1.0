import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError, MENSAJE_SIN_PERMISO } from '../../../pruebas/api-falsa';
import { listaFalsa, type RolQueConsulta } from '../../../pruebas/plantillas-falsas';
import { ponerMarca } from '../../../lib/marca';
import type { CambiosPlantilla, ListaPlantillas, ModoPruebas } from './api';
import { ContenidoPlantillas } from './pantalla-plantillas';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

afterEach(() => {
  ponerMarca(null);
  vi.unstubAllGlobals();
});

interface Llamada {
  metodo: string;
  ruta: string;
  cuerpo: unknown;
}

const respuesta = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status: estado });

/** API en memoria: guarda los cambios como la real. `fallas` responde un error en una ruta. */
function api(
  datos: ListaPlantillas,
  fallas: Record<string, { estado: number; error: object }> = {},
) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, opciones: RequestInit = {}) => {
      const metodo = opciones.method ?? 'GET';
      const ruta = url.replace('/v1/plantillas-correo', '');
      const cuerpo: unknown =
        typeof opciones.body === 'string' ? JSON.parse(opciones.body) : undefined;
      if (!url.startsWith('/v1/plantillas-correo')) {
        return Promise.resolve(respuesta(401, { error: { codigo: 'NO_AUTENTICADO' } }));
      }
      if (metodo !== 'GET' || ruta !== '') llamadas.push({ metodo, ruta, cuerpo });
      const falla = fallas[`${metodo} ${ruta}`];
      if (falla) return Promise.resolve(respuesta(falla.estado, { error: falla.error }));
      if (ruta === '/historial') {
        return Promise.resolve(
          respuesta(200, {
            datos: [
              {
                id: '1',
                creado_en: '2026-12-24T15:00:00.000Z',
                accion: 'plantilla_correo.editar',
                usuario: 'Soporte NOVIT',
                empresa: null,
                clave: 'bienvenida',
                nombre: 'Bienvenida',
                antes: { asunto: null },
                despues: { clave: 'bienvenida', asunto: 'Hola' },
              },
            ],
          }),
        );
      }
      if (ruta === '/modo-pruebas') {
        Object.assign(datos.modo_pruebas, cuerpo as Partial<ModoPruebas>);
        return Promise.resolve(respuesta(200, datos.modo_pruebas));
      }
      if (ruta === '') {
        if (metodo === 'PATCH') {
          const { rol, activa } = cuerpo as { rol: string; activa: boolean };
          for (const p of datos.plantillas) {
            if (p.rol === rol && p.puede.activar) p.activa = activa;
          }
        }
        return Promise.resolve(respuesta(200, datos));
      }
      const [, clave, accion] = ruta.split('/');
      const p = datos.plantillas.find((x) => x.clave === clave);
      if (!p) return Promise.resolve(respuesta(404, { error: { codigo: 'NO_ENCONTRADO' } }));
      if (accion === 'prueba') {
        return Promise.resolve(
          respuesta(200, { destino: 'p***', mensaje: 'Enviamos el correo de prueba a p***.' }),
        );
      }
      if (accion === 'restablecer') Object.assign(p, p.original);
      else Object.assign(p, cuerpo as CambiosPlantilla);
      return Promise.resolve(respuesta(200, p));
    }),
  );
  return llamadas;
}

async function abrir(rol: RolQueConsulta, datos = listaFalsa(rol), fallas = {}) {
  const llamadas = api(datos, fallas);
  render(<ContenidoPlantillas esNovit={rol === 'superadmin'} />);
  await screen.findByRole('tablist', { name: 'Plantillas por rol' });
  return llamadas;
}

const elegir = (nombre: string) => {
  const lista = screen.getByRole('list', { name: 'Plantillas' });
  const texto = within(lista).getByText(nombre, { selector: 'b' });
  const boton = texto.closest('button');
  if (!boton) throw new Error(`Falta ${nombre}`);
  fireEvent.click(boton);
};
const pestana = (nombre: RegExp) => {
  fireEvent.click(screen.getByRole('tab', { name: nombre }));
};
const boton = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const mensaje = () => screen.getByLabelText<HTMLTextAreaElement>('Mensaje');
const asunto = () => screen.getByLabelText<HTMLInputElement>('Asunto');
const previa = () => screen.getByTitle<HTMLIFrameElement>(/^Vista previa de/);

describe('Plantillas de correo · permisos por rol (RN-NOT-08, #562)', () => {
  it('el superadmin ve los 60 correos por rol, el modo de pruebas y el historial', async () => {
    await abrir('superadmin');
    const cuentas = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(cuentas).toHaveLength(6);
    expect(cuentas.reduce((n, t) => n + Number(/\((\d+)\)/.exec(t)?.[1]), 0)).toBe(60);
    expect(screen.getByRole('switch', { name: 'Modo de pruebas' })).toBeTruthy();
    expect(boton('Historial de cambios')).toBeTruthy();
    expect(asunto().value).not.toBe('');
  });

  it('el admin de empresa activa y ajusta los días, sin editar el texto ni ver el modo de pruebas', async () => {
    const llamadas = await abrir('admin_empresa');
    expect(screen.queryByRole('switch', { name: 'Modo de pruebas' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Historial de cambios' })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Superadmin|aseguradora/ })).toBeNull();
    elegir('Curso por vencer');
    expect(screen.queryByLabelText('Asunto')).toBeNull();
    expect(screen.queryByLabelText('Mensaje')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Volver al original' })).toBeNull();
    expect(boton('Enviarme una prueba')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('días antes de la fecha límite'), {
      target: { value: '5' },
    });
    fireEvent.click(boton('Guardar cambios'));
    await screen.findByText('Se guardaron los cambios de «Curso por vencer».');
    expect(llamadas).toEqual([
      {
        metodo: 'PATCH',
        ruta: '/automatizacion_curso_por_vencer',
        cuerpo: { config: { tipo: 'dias', valor: 5 } },
      },
    ]);
  });

  it('T-173: en la marca de salud los roles y los nombres usan su vocabulario', async () => {
    ponerMarca('sanna');
    await abrir('admin_empresa');
    const roles = screen.getAllByRole('tab').map((t) => t.textContent.replace(/ \(.*/, ''));
    expect(roles).toEqual(['Afiliado', 'Asesor de salud', 'Gestor del plan', 'Todos los roles']);
    expect(document.body.textContent).not.toMatch(/Recordatorio de la empresa|Admin de empresa/);
    const previa = screen.getByTitle(/^Vista previa de/).getAttribute('srcdoc');
    expect(previa).toContain('SANNA');
    expect(previa).not.toMatch(/FeSeguros|Escuela de Prevención/);
  });

  it('T-177: en SANNA el aviso al activar dice «planes», no «empresas»', async () => {
    ponerMarca('sanna');
    await abrir('admin_aseguradora');
    fireEvent.click(screen.getByRole('switch', { name: 'Enviar «Resumen mensual de planes»' }));
    await screen.findByText(/^«Resumen mensual de planes» está (activa|desactivada)/);
  });

  it('el admin de aseguradora ve los correos de su rol y los de todos; estos no los cambia', async () => {
    await abrir('admin_aseguradora');
    expect(screen.getAllByRole('tab').map((t) => t.textContent.replace(/ \(.*/, ''))).toEqual([
      'Admin de aseguradora',
      'Todos los roles',
    ]);
    pestana(/Todos los roles/);
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Activar todas' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
  });
});

describe('Plantillas de correo · activar y desactivar', () => {
  it('las 12 fijas llevan candado y no interruptor', async () => {
    await abrir('superadmin');
    let candados = 0;
    for (const t of screen.getAllByRole('tab')) {
      fireEvent.click(t);
      candados += screen.queryAllByTitle('Siempre activa').length;
    }
    expect(candados).toBe(12);
    pestana(/Trabajador/);
    expect(screen.queryByRole('switch', { name: 'Enviar «Enlace de activación»' })).toBeNull();
    elegir('Enlace de activación');
    expect(screen.getByText(/Se puede cambiar el texto, pero no desactivar/)).toBeTruthy();
  });

  it('el interruptor guarda el estado y la vista previa dice que no se envía', async () => {
    const llamadas = await abrir('superadmin');
    fireEvent.click(screen.getByRole('switch', { name: 'Enviar «Bienvenida»' }));
    await screen.findByText('«Bienvenida» está desactivada: ya no se envía.');
    expect(llamadas).toEqual([{ metodo: 'PATCH', ruta: '/bienvenida', cuerpo: { activa: false } }]);
    expect(
      screen.getByRole('switch', { name: 'Enviar «Bienvenida»' }).getAttribute('aria-checked'),
    ).toBe('false');
    expect(screen.getByText('Está desactivada: este correo no se envía.')).toBeTruthy();
  });

  it('si NOVIT la desactivó, muestra el 409 de la API y no cambia', async () => {
    const texto = 'NOVIT desactivó este correo en toda la plataforma.';
    const datos = listaFalsa('admin_empresa');
    const p = datos.plantillas.find((x) => x.clave === 'bienvenida');
    if (p) p.activa = false;
    await abrir('admin_empresa', datos, {
      'PATCH /bienvenida': { estado: 409, error: { codigo: 'CONFLICTO', mensaje: texto } },
    });
    const interruptor = screen.getByRole('switch', { name: 'Enviar «Bienvenida»' });
    fireEvent.click(interruptor);
    expect((await screen.findByRole('alert')).textContent).toContain(texto);
    expect(interruptor.getAttribute('aria-checked')).toBe('false');
  });

  it('«Desactivarlas» y «Activar todas» cambian el rol elegido', async () => {
    const llamadas = await abrir('superadmin');
    pestana(/Supervisor/);
    fireEvent.click(boton('Desactivarlas'));
    await screen.findByText(/Las de seguridad siguen activas/);
    expect(llamadas).toEqual([
      { metodo: 'PATCH', ruta: '', cuerpo: { rol: 'supervisor', activa: false } },
    ]);
    for (const s of screen.getAllByRole('switch', { name: /^Enviar/ })) {
      expect(s.getAttribute('aria-checked')).toBe('false');
    }
    expect(boton('Desactivarlas').disabled).toBe(true);
    fireEvent.click(boton('Activar todas'));
    await screen.findByText('Plantillas de este rol activadas.');
  });

  it('el buscador no distingue tildes y avisa si no hay resultados', async () => {
    await abrir('superadmin');
    const buscador = screen.getByLabelText('Buscar plantilla');
    fireEvent.change(buscador, { target: { value: 'ACTIVACION' } });
    expect(screen.getByText('Enlace de activación', { selector: 'b' })).toBeTruthy();
    fireEvent.change(buscador, { target: { value: 'zzz' } });
    expect(screen.getByText('No hay plantillas con ese nombre.')).toBeTruthy();
  });
});

describe('Plantillas de correo · editor', () => {
  it('un dato de la persona se agrega en el cursor, y en el asunto si se escribía ahí', async () => {
    await abrir('superadmin');
    elegir('Curso aprobado y certificado');
    fireEvent.change(mensaje(), { target: { value: 'Hola , bien hecho.' } });
    fireEvent.focus(mensaje());
    mensaje().setSelectionRange(5, 5);
    fireEvent.click(boton('nombre'));
    expect(mensaje().value).toBe('Hola {{nombre}}, bien hecho.');
    expect(document.activeElement).toBe(mensaje());
    expect(mensaje().selectionStart).toBe(15);

    fireEvent.focus(asunto());
    asunto().setSelectionRange(0, asunto().value.length);
    fireEvent.click(boton('nota'));
    expect(asunto().value).toBe('{{nota}}');
  });

  it('una variable desconocida es error del campo y no deja guardar (RN-NOT-08)', async () => {
    const llamadas = await abrir('superadmin');
    fireEvent.change(mensaje(), { target: { value: 'Hola {{apodo}}' } });
    expect(screen.getByText('{{apodo}} no existe en este correo.')).toBeTruthy();
    expect(mensaje().getAttribute('aria-invalid')).toBe('true');
    expect(boton('Guardar cambios').disabled).toBe(true);
    fireEvent.change(mensaje(), { target: { value: 'Hola {{ nombre }}' } });
    expect(screen.getByText(/Revisa las llaves/)).toBeTruthy();
    fireEvent.change(mensaje(), { target: { value: '  ' } });
    expect(screen.getByText('El mensaje lleva de 1 a 2000 caracteres.')).toBeTruthy();
    expect(llamadas).toEqual([]);
  });

  it('guarda solo lo que cambió y quita «Sin guardar»', async () => {
    const llamadas = await abrir('superadmin');
    expect(boton('Guardar cambios').disabled).toBe(true);
    fireEvent.change(asunto(), { target: { value: 'Hola, {{nombre}}' } });
    expect(screen.getAllByText(/Sin guardar/).length).toBeGreaterThan(0);
    fireEvent.click(boton('Guardar cambios'));
    await screen.findByText('Se guardaron los cambios de «Bienvenida».');
    expect(llamadas).toEqual([
      { metodo: 'PATCH', ruta: '/bienvenida', cuerpo: { asunto: 'Hola, {{nombre}}' } },
    ]);
    expect(screen.queryByText(/Sin guardar/)).toBeNull();
    expect(asunto().value).toBe('Hola, {{nombre}}');
  });

  it('conserva lo escrito al pasar a otra plantilla y volver', async () => {
    await abrir('superadmin');
    fireEvent.change(asunto(), { target: { value: 'Borrador' } });
    elegir('Curso asignado');
    expect(asunto().value).not.toBe('Borrador');
    elegir('Bienvenida');
    expect(asunto().value).toBe('Borrador');
  });

  it('muestra en el campo el 422 de la API', async () => {
    await abrir('superadmin', undefined, {
      'PATCH /bienvenida': {
        estado: 422,
        error: {
          codigo: 'VALIDACION',
          mensaje: 'Revisa los datos.',
          fields: [{ campo: 'asunto', codigo: 'RN-NOT-08', mensaje: 'Error del asunto.' }],
        },
      },
    });
    fireEvent.change(asunto(), { target: { value: 'Otro' } });
    fireEvent.click(boton('Guardar cambios'));
    await screen.findByText('Error del asunto.');
    expect(asunto().getAttribute('aria-invalid')).toBe('true');
    expect(asunto().value).toBe('Otro');
  });

  it('frecuencia, día y hora (RN-NOT-09)', async () => {
    const llamadas = await abrir('superadmin');
    pestana(/Supervisor/);
    elegir('Resumen semanal del equipo');
    fireEvent.change(screen.getByLabelText('Frecuencia'), { target: { value: 'mensual' } });
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '09:00' } });
    fireEvent.click(boton('Guardar cambios'));
    await waitFor(() => {
      expect(llamadas[0]?.cuerpo).toEqual({
        config: { tipo: 'frecuencia', frecuencia: 'mensual', dia: 15, hora: '09:00' },
      });
    });
    fireEvent.change(screen.getByLabelText('Frecuencia'), { target: { value: 'diaria' } });
    expect(screen.queryByLabelText('Día')).toBeNull();
  });

  it('los días van de 1 a 90 (RN-NOT-09)', async () => {
    await abrir('admin_empresa');
    elegir('Inactividad');
    fireEvent.change(screen.getByLabelText('días sin avanzar'), { target: { value: '91' } });
    expect(screen.getByText('Los días van de 1 a 90.')).toBeTruthy();
    expect(boton('Guardar cambios').disabled).toBe(true);
  });

  it('«Volver al original» pide confirmar y restablece en la API', async () => {
    const datos = listaFalsa('superadmin');
    const p = datos.plantillas.find((x) => x.clave === 'bienvenida');
    if (p) p.asunto = 'Asunto cambiado';
    const llamadas = await abrir('superadmin', datos);
    fireEvent.click(boton('Volver al original'));
    expect(llamadas).toEqual([]);
    fireEvent.click(boton('Sí, volver al original'));
    await screen.findByText('«Bienvenida» volvió al texto original.');
    expect(llamadas).toEqual([
      { metodo: 'POST', ruta: '/bienvenida/restablecer', cuerpo: undefined },
    ]);
    expect(asunto().value).toBe(p?.original.asunto);
    expect(boton('Volver al original').disabled).toBe(true);
  });

  it('«Enviarme una prueba» dice a dónde salió', async () => {
    const llamadas = await abrir('admin_empresa');
    fireEvent.click(boton('Enviarme una prueba'));
    await screen.findByText('Enviamos el correo de prueba a p***.');
    expect(llamadas[0]?.ruta).toBe('/bienvenida/prueba');
  });
});

describe('Plantillas de correo · vista previa', () => {
  it('va en un iframe sin scripts, con datos de ejemplo, sin enlaces y se actualiza al escribir', async () => {
    await abrir('superadmin');
    expect(previa().getAttribute('sandbox')).toBe('allow-same-origin');
    expect(previa().srcdoc).not.toMatch(/\{\{| href=/);
    fireEvent.change(mensaje(), { target: { value: '<script>x</script> {{raro}}' } });
    await waitFor(() => {
      expect(previa().srcdoc).toContain('&lt;script&gt;x&lt;/script&gt;');
    });
    expect(previa().srcdoc).not.toContain('<script>');
    expect(previa().srcdoc).toContain('{{raro}}');
    fireEvent.click(boton('Computadora'));
    expect(boton('Computadora').getAttribute('aria-pressed')).toBe('true');
  });

  it('dice para quién sale según el modo de pruebas', async () => {
    await abrir('superadmin');
    expect(screen.getByText('Para: pruebas@novit.test (prueba)')).toBeTruthy();
  });
});

describe('Plantillas de correo · modo de pruebas (RN-NOT-10)', () => {
  it('sin el dominio verificado explica por qué no se apaga y no llama a la API', async () => {
    const llamadas = await abrir('superadmin');
    const interruptor = screen.getByRole('switch', { name: 'Modo de pruebas' });
    expect(interruptor.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Para apagarlo falta verificar el dominio de correo.')).toBeTruthy();
    fireEvent.click(interruptor);
    expect((await screen.findByRole('alert')).textContent).toContain('falta verificar el dominio');
    expect(llamadas).toEqual([]);
  });

  it('con el dominio verificado pregunta antes de apagarlo', async () => {
    const llamadas = await abrir('superadmin', listaFalsa('superadmin', true));
    const interruptor = screen.getByRole('switch', { name: 'Modo de pruebas' });
    fireEvent.click(interruptor);
    expect(
      screen.getByRole('dialog', { name: '¿Enviar los correos a los usuarios?' }),
    ).toBeTruthy();
    fireEvent.click(boton('Seguir en pruebas'));
    expect(llamadas).toEqual([]);
    fireEvent.click(interruptor);
    fireEvent.click(boton('Sí, enviar a los usuarios'));
    await screen.findByText('Modo de pruebas apagado');
    expect(llamadas).toEqual([
      { metodo: 'PATCH', ruta: '/modo-pruebas', cuerpo: { activo: false } },
    ]);
    expect(screen.queryByLabelText('Correo que recibe todo')).toBeNull();
    expect(screen.getByText('Para: el usuario que corresponde')).toBeTruthy();
  });

  it('cambia el buzón y valida el correo', async () => {
    const llamadas = await abrir('superadmin');
    const buzon = screen.getByLabelText('Correo que recibe todo');
    fireEvent.change(buzon, { target: { value: 'nada' } });
    fireEvent.click(boton('Guardar'));
    expect(screen.getByText('Escribe un correo válido.')).toBeTruthy();
    fireEvent.change(buzon, { target: { value: 'otro@novit.test' } });
    fireEvent.click(boton('Guardar'));
    await screen.findByText('Los correos de prueba llegarán a otro@novit.test.');
    expect(llamadas).toEqual([
      {
        metodo: 'PATCH',
        ruta: '/modo-pruebas',
        cuerpo: { activo: true, correo: 'otro@novit.test' },
      },
    ]);
  });
});

describe('Plantillas de correo · historial y errores', () => {
  it('el historial muestra quién cambió qué', async () => {
    await abrir('superadmin');
    fireEvent.click(boton('Historial de cambios'));
    expect(await screen.findByText('Soporte NOVIT')).toBeTruthy();
    expect(screen.getByText(/editó «Bienvenida»/)).toBeTruthy();
    expect(screen.getByText('24/12/2026 10:00')).toBeTruthy();
  });

  it('si la carga falla queda la alerta, sin «Cargando…», y se puede reintentar (#343)', async () => {
    apiConError(403);
    render(<ContenidoPlantillas esNovit={false} />);
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    api(listaFalsa('admin_empresa'));
    fireEvent.click(boton('Reintentar'));
    expect(await screen.findByRole('tablist')).toBeTruthy();
  });

  it('sin plantillas en su alcance muestra el estado vacío', async () => {
    api({ ...listaFalsa('admin_empresa'), plantillas: [] });
    render(<ContenidoPlantillas esNovit={false} />);
    expect(await screen.findByText('No hay plantillas de correo en tu alcance.')).toBeTruthy();
  });
});
