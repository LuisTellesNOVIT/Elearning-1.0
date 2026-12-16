import { describe, expect, it } from 'vitest';
import type { RelojNotificaciones } from './notificaciones.service.js';
import { esHorarioNocturno, esperaHastaApertura } from './reglas-envio.js';
import { momentoDeArgumento, relojDesde } from './reloj-corrida.js';

/** Un instante a la hora de Lima (UTC−5) de un día. */
const lima = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-05:00`);

/** El reloj real del proceso, como lo deja NotificacionesModule. */
const relojReal = (real: () => number): RelojNotificaciones => ({ ahora: () => new Date(real()) });

describe('#338 · RN-NOT-02: las tareas con momento fijo deciden el horario con ese momento', () => {
  it.each(['21:30', '23:59', '06:59'])(
    'CP-ENC-04: la tarea de encuestas fijada a las 10:00 de Lima envía enseguida aunque el reloj real marque las %s',
    (hora) => {
      // 06:59 es la madrugada del día siguiente: la tarea se fija a las 10:00 del día anterior.
      let real = lima(hora === '06:59' ? '2026-12-16' : '2026-12-15', hora).getTime();
      const reloj = relojReal(() => real);
      expect(esHorarioNocturno(reloj.ahora())).toBe(true);

      relojDesde(reloj, lima('2026-12-15', '10:00'), () => real);
      expect(reloj.ahora()).toEqual(lima('2026-12-15', '10:00'));
      expect(esHorarioNocturno(reloj.ahora())).toBe(false);
      expect(esperaHastaApertura(reloj.ahora())).toBe(0);

      // El reloj avanza desde el momento fijado, al paso del real.
      real += 90_000;
      expect(reloj.ahora()).toEqual(new Date(lima('2026-12-15', '10:00').getTime() + 90_000));
    },
  );

  it('una tarea fijada a las 22:00 de Lima deja el aviso esperando a las 07:00 aunque se corra de día', () => {
    const real = lima('2026-12-15', '10:00').getTime();
    const reloj = relojReal(() => real);
    relojDesde(reloj, lima('2026-12-15', '22:00'), () => real);
    expect(esHorarioNocturno(reloj.ahora())).toBe(true);
    expect(esperaHastaApertura(reloj.ahora())).toBe(9 * 3600);
  });

  it('sin desfase deja el reloj como estaba', () => {
    let real = 0;
    const reloj = relojReal(() => real);
    relojDesde(reloj, new Date(0), () => real);
    real = 5_000;
    expect(reloj.ahora()).toEqual(new Date(5_000));
  });

  it('lee el momento de la línea de órdenes y rechaza uno inválido', () => {
    const argv = ['node', 'tarea.js', '--envios=2026-12-05T12:00:00Z'];
    expect(momentoDeArgumento(argv, 'envios')).toEqual(new Date('2026-12-05T12:00:00Z'));
    expect(momentoDeArgumento(argv, 'ahora')).toBeUndefined();
    expect(() => momentoDeArgumento(['--envios=ayer'], 'envios')).toThrow(
      '--envios debe ser una fecha ISO 8601.',
    );
  });
});
