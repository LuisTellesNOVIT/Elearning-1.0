import { describe, expect, it } from 'vitest';
import {
  armarMensaje,
  audienciaDeRoles,
  ESPERAS_REINTENTO_SEGUNDOS,
  esHorarioNocturno,
  esperaHastaApertura,
  INTENTOS_MAXIMOS,
  PLANTILLAS_DE_SOLICITUD,
  proximaApertura,
  REMITENTE_ADMINISTRACION,
  remitente,
  rellenar,
  textoAHtml,
  variablesDe,
} from './reglas-envio.js';

/** Instante a partir de la hora de Lima (UTC−5). */
const lima = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-05:00`);

describe('RN-NOT-02: horario de los avisos (hora de Lima)', () => {
  it.each([
    ['20:59', false],
    ['21:00', true],
    ['22:30', true],
    ['00:00', true],
    ['06:59', true],
    ['07:00', false],
    ['12:00', false],
  ])('CP-NOT-01: a las %s es horario nocturno = %s', (hora, nocturno) => {
    expect(esHorarioNocturno(lima('2026-12-14', hora))).toBe(nocturno);
  });

  it('CP-NOT-01: de noche el aviso espera a las 07:00 de Lima del día siguiente o del mismo día', () => {
    expect(proximaApertura(lima('2026-12-14', '21:00'))).toEqual(lima('2026-12-15', '07:00'));
    expect(proximaApertura(lima('2026-12-14', '22:30'))).toEqual(lima('2026-12-15', '07:00'));
    expect(proximaApertura(lima('2026-12-15', '06:59'))).toEqual(lima('2026-12-15', '07:00'));
    // Fin de año: pasa al 1 de enero.
    expect(proximaApertura(lima('2026-12-31', '23:10'))).toEqual(lima('2027-01-01', '07:00'));
    expect(esperaHastaApertura(lima('2026-12-14', '22:30'))).toBe(8.5 * 3600);
    expect(esperaHastaApertura(lima('2026-12-15', '06:59'))).toBe(60);
  });

  it('CP-NOT-01: el de las 20:59 sale sin esperar', () => {
    expect(esperaHastaApertura(lima('2026-12-14', '20:59'))).toBe(0);
    expect(proximaApertura(lima('2026-12-14', '20:59'))).toEqual(lima('2026-12-14', '20:59'));
  });

  it('CP-NOT-01: salen de noche los 6 códigos y enlaces que pide la propia persona (#32) y la invitación', () => {
    expect([...PLANTILLAS_DE_SOLICITUD].sort()).toEqual(
      [
        'activacion_codigo',
        'codigo_2fa',
        'invitacion',
        'pin_recuperacion',
        'recuperacion_password',
        'solicitud_codigo',
        'solicitud_reenvio_enlace',
        // HU-A14 (#78): el enlace de la solicitud aprobada y el «Reenviar enlace» del panel.
        'solicitud_aprobada',
        'activacion_enlace',
        // HU-T12 (#89): el código que verifica el correo nuevo del perfil (RN-NOT-02).
        'correo_cambio_codigo',
      ].sort(),
    );
    for (const aviso of [
      'certificado_por_vencer',
      'reporte_programado',
      'exportacion_lista',
      // HU-T12 (#89): el aviso al correo anterior no es un código; espera a las 07:00.
      'correo_cambio_aviso',
    ]) {
      expect(PLANTILLAS_DE_SOLICITUD.has(aviso)).toBe(false);
    }
  });
});

describe('RN-NOT-03: reintentos', () => {
  it('CP-NOT-02: 3 reintentos, al minuto, a los 5 y a los 30; 4 intentos en total', () => {
    expect(ESPERAS_REINTENTO_SEGUNDOS).toEqual([60, 300, 1800]);
    expect(INTENTOS_MAXIMOS).toBe(4);
  });
});

describe('RN-NOT-06: remitente según quién recibe', () => {
  const portal = { dominio: 'Escuela.FeSegurosPeru.com', nombre_portal: 'Escuela de Prevención' };

  it('CP-INT-10: el trabajador recibe desde no-responder@ del dominio del portal', () => {
    expect(remitente('trabajador', portal)).toBe(
      'Escuela de Prevención <no-responder@escuela.fesegurosperu.com>',
    );
  });

  it('CP-INT-10: el admin recibe desde notificaciones@novitlearning.pe', () => {
    expect(remitente('administracion', portal)).toBe(REMITENTE_ADMINISTRACION);
    expect(REMITENTE_ADMINISTRACION).toContain('<notificaciones@novitlearning.pe>');
    // Sin portal (aviso interno), también desde notificaciones@.
    expect(remitente('trabajador', null)).toBe(REMITENTE_ADMINISTRACION);
  });

  it('P-126 (#227): con un rol de administración la persona es administración; el supervisor, trabajador', () => {
    expect(audienciaDeRoles(['trabajador'])).toBe('trabajador');
    expect(audienciaDeRoles(['trabajador', 'supervisor'])).toBe('trabajador');
    expect(audienciaDeRoles(['trabajador', 'admin_empresa'])).toBe('administracion');
    expect(audienciaDeRoles(['admin_aseguradora'])).toBe('administracion');
    expect(audienciaDeRoles(['superadmin'])).toBe('administracion');
  });

  it('el nombre del portal no puede romper la cabecera del remitente', () => {
    expect(remitente('trabajador', { dominio: 'a.pe', nombre_portal: 'Mi <portal>\r\n' })).toBe(
      'Mi portal <no-responder@a.pe>',
    );
  });
});

describe('Plantillas (03 §4.10)', () => {
  it('lista las variables y las rellena', () => {
    expect(variablesDe('Hola, {{nombre}}: {{ curso }} y {{nombre}}')).toEqual(['nombre', 'curso']);
    expect(rellenar('Hola, {{nombre}}', { nombre: 'Rosa' })).toBe('Hola, Rosa');
    expect(() => rellenar('{{curso}}', {})).toThrow(/Falta la variable «curso»/);
  });

  it('arma el correo: asunto en una línea, texto y HTML escapado con enlaces', () => {
    const m = armarMensaje(
      {
        asunto: 'Tu certificado de {{curso}}',
        cuerpo: 'Hola, {{nombre}}:\n\nMíralo aquí:\n{{enlace}}',
      },
      {
        curso: 'Uso de EPP\n',
        nombre: 'Rosa <b>',
        enlace: 'https://escuela.fesegurosperu.com/certificados?a=1&b=2',
      },
    );
    expect(m.asunto).toBe('Tu certificado de Uso de EPP ');
    expect(m.texto).toContain('Hola, Rosa <b>:');
    expect(m.html).toContain('Hola, Rosa &lt;b&gt;:');
    expect(m.html).not.toContain('<b>');
    expect(m.html).toContain(
      '<a href="https://escuela.fesegurosperu.com/certificados?a=1&amp;b=2">',
    );
  });

  it('textoAHtml separa párrafos y respeta los saltos de línea', () => {
    expect(textoAHtml('Uno\ndos\n\nTres')).toBe('<p>Uno<br>dos</p><p>Tres</p>');
  });
});
