import { CATALOGO_CORREOS } from '@novit/reglas';
import { describe, expect, it, vi } from 'vitest';
import type { ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import type { ParConEmpresa } from '../../reportes/pares-cumplimiento.js';
import type { AvisosProgramadosService } from './avisos-programados.service.js';
import { AvisosProgramadosTarea, TEMA_AVISOS } from './avisos-programados.tarea.js';
import {
  diasDelResumen,
  type Frecuencia,
  mesDelResumen,
  periodoDelTurno,
  turnoPendiente,
  ultimoTurno,
} from './calendario.js';
import {
  certificadosPorVencer,
  conMiles,
  cruzaUmbral,
  hayAtrasosNuevos,
  type PolizaAviso,
  polizaPorVencer,
} from './cifras.js';
import { fallosSeguidos, motivoLegible } from './integraciones-caidas.js';
import { AVISOS_ASEGURADORA, AVISOS_EMPRESA, AVISOS_PLATAFORMA } from './lecturas.js';

// RN-NOT-12 (T-135 #562): calendario y cifras de los avisos programados, sin base ni red.

/** «2027-01-11 08:00» en hora de Lima. */
const lima = (texto: string): Date => new Date(`${texto.replace(' ', 'T')}:00-05:00`);
const dia = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

const DIARIA: Frecuencia = { tipo: 'frecuencia', frecuencia: 'diaria', hora: '08:00' };
const LUNES: Frecuencia = { ...DIARIA, frecuencia: 'semanal', dia: 1 };
const QUINCE: Frecuencia = { ...DIARIA, frecuencia: 'mensual', dia: 15, hora: '10:30' };

describe('RN-NOT-12: turnos según la frecuencia configurada, en hora de Lima', () => {
  it.each([
    [DIARIA, '2027-01-12 08:00', '2027-01-12 08:00'],
    [DIARIA, '2027-01-12 07:59', '2027-01-11 08:00'],
    // Lunes 11/01/2027.
    [LUNES, '2027-01-11 08:00', '2027-01-11 08:00'],
    [LUNES, '2027-01-11 07:59', '2027-01-04 08:00'],
    [LUNES, '2027-01-17 20:59', '2027-01-11 08:00'],
    [QUINCE, '2027-01-15 10:30', '2027-01-15 10:30'],
    [QUINCE, '2027-01-15 10:29', '2026-12-15 10:30'],
  ])('%o en %s → %s', (f, ahora, esperado) => {
    expect(ultimoTurno(f, lima(ahora))).toEqual(lima(esperado));
  });

  it('antes de la hora no toca; a la hora, sí; y una segunda corrida ya no', () => {
    const ayer = lima('2027-01-11 08:05');
    expect(turnoPendiente(DIARIA, ayer, lima('2027-01-12 07:45'))).toBeNull();
    expect(turnoPendiente(DIARIA, ayer, lima('2027-01-12 08:00'))?.momento).toEqual(
      lima('2027-01-12 08:00'),
    );
    expect(turnoPendiente(DIARIA, lima('2027-01-12 08:00'), lima('2027-01-12 08:15'))).toBeNull();
  });

  it('si la tarea no corrió tres días, atiende un solo turno con los casos de todos', () => {
    expect(turnoPendiente(DIARIA, lima('2027-01-09 08:05'), lima('2027-01-12 15:00'))).toEqual({
      frecuencia: DIARIA,
      momento: lima('2027-01-12 08:00'),
      desde: lima('2027-01-09 08:00'),
    });
  });

  it('el periodo no depende de la hora: cambiarla no repite el envío', () => {
    const p = (f: Frecuencia, m: string) => periodoDelTurno({ frecuencia: f, momento: lima(m) });
    expect(p(DIARIA, '2027-01-12 08:00')).toBe('2027-01-12');
    expect(p(DIARIA, '2027-01-12 20:00')).toBe('2027-01-12');
    expect(p({ ...LUNES, dia: 3 }, '2027-01-13 09:00')).toBe('semana-2027-01-11');
    expect(p(QUINCE, '2027-01-15 10:30')).toBe('mes-2027-01');
  });

  it('días que cuenta un resumen y mes del resumen de cartera', () => {
    const semana = { frecuencia: LUNES, momento: lima('2027-01-11 08:00') };
    expect(diasDelResumen(semana)).toEqual({ desde: dia('2027-01-04'), hasta: dia('2027-01-10') });
    const mes = {
      frecuencia: { ...QUINCE, dia: 1 },
      momento: lima('2027-01-01 10:30'),
    };
    expect(diasDelResumen(mes)).toEqual({ desde: dia('2026-12-01'), hasta: dia('2026-12-31') });
    expect(mesDelResumen(mes)).toBe('diciembre de 2026');
  });
});

const par = (d: Partial<ParConEmpresa>): ParConEmpresa =>
  ({
    empresa_id: 'e',
    usuario_id: 'u',
    sede_id: 's',
    curso_id: 'c',
    alto_riesgo: false,
    obligatorio: true,
    usuario_activo: true,
    estado: 'en_curso',
    fecha_limite: null,
    vence_en: null,
    ...d,
  }) as ParConEmpresa;

describe('RN-NOT-12: casos nuevos', () => {
  const hoy = dia('2027-01-12');
  const ayer = dia('2027-01-11');

  it.each([
    ['venció ayer', { fecha_limite: ayer }, true],
    ['vence hoy: aún está a tiempo', { fecha_limite: hoy }, false],
    ['venció antes del turno anterior', { fecha_limite: dia('2027-01-10') }, false],
    ['aprobado', { fecha_limite: ayer, estado: 'aprobado' as const }, false],
    ['opcional', { fecha_limite: ayer, obligatorio: false }, false],
    ['dado de baja', { fecha_limite: ayer, usuario_activo: false }, false],
    ['su certificado venció ayer', { estado: 'vencido' as const, vence_en: ayer }, true],
    ['desaprobado sin fecha límite', { estado: 'desaprobado' as const }, false],
  ])('atrasos: %s', (_n, d, esperado) => {
    expect(hayAtrasosNuevos([par(d)], ayer, hoy)).toBe(esperado);
  });

  it('certificados del equipo: cuenta los «Por vencer» del plazo y avisa solo si entró uno', () => {
    const contar = (vence: string[]) =>
      certificadosPorVencer(
        vence.map((v, i) =>
          par({ usuario_id: `u${String(i)}`, estado: 'por_vencer', vence_en: dia(v) }),
        ),
        30,
        hoy,
        lima('2027-01-11 08:00'),
        lima('2027-01-12 08:00'),
      );
    // El 11/02 está a 30 días del 12/01.
    expect(contar(['2027-02-11', '2027-01-20'])).toEqual({ cantidad: 2, nuevos: true });
    expect(contar(['2027-01-20', '2027-02-12'])).toEqual({ cantidad: 1, nuevos: false });
  });

  const poliza = (d: Partial<PolizaAviso>): PolizaAviso => ({
    id: 'p1',
    empresa_id: 'e',
    numero: 'SCTR-1',
    vigencia_desde: dia('2026-02-12'),
    vigencia_hasta: dia('2027-02-11'),
    estado: 'vigente',
    creado_en: lima('2026-02-12 09:00'),
    ...d,
  });

  it('pólizas: dentro del plazo, sin renovar, y cuándo entró', () => {
    expect(polizaPorVencer([poliza({})], 30, hoy)?.entro).toEqual(lima('2027-01-12 00:00'));
    expect(polizaPorVencer([poliza({})], 29, hoy)).toBeNull();
    expect(polizaPorVencer([poliza({ estado: 'anulada' })], 30, hoy)).toBeNull();
    const tarde = lima('2027-01-12 09:00');
    expect(polizaPorVencer([poliza({ creado_en: tarde })], 30, hoy)?.entro).toEqual(tarde);
    const nueva = poliza({
      id: 'p2',
      vigencia_desde: dia('2027-02-12'),
      vigencia_hasta: dia('2028-02-11'),
    });
    expect(polizaPorVencer([poliza({}), nueva], 30, hoy)).toBeNull();
    // Con un hueco no es una renovación (RN-ACT-02).
    const conHueco = { ...nueva, vigencia_desde: dia('2027-02-14') };
    expect(polizaPorVencer([poliza({}), conHueco], 30, hoy)?.id).toBe('p1');
  });

  it('bajo cumplimiento: solo al cruzar el umbral', () => {
    expect(cruzaUmbral(61, 60, 60)).toBe(true);
    expect(cruzaUmbral(60, 54, 60)).toBe(false);
    expect(cruzaUmbral(80, 61, 60)).toBe(false);
    expect(cruzaUmbral(undefined, 0, 60)).toBe(false);
  });

  it('miles con espacio, como el catálogo', () => {
    expect([0, 999, 1240, 1234567].map(conMiles)).toEqual(['0', '999', '1 240', '1 234 567']);
  });
});

describe('RN-NOT-12: integraciones caídas', () => {
  const e = (estado: string, error: string | null = null) => ({
    estado,
    error,
    actualizado_en: new Date(0),
  });

  it('cuenta los fallos desde el último envío que salió', () => {
    expect(
      fallosSeguidos([e('fallido', 'x'), e('en_cola', 'y'), e('enviado'), e('fallido', 'z')]),
    ).toHaveLength(2);
    expect(fallosSeguidos([e('entregado'), e('fallido', 'x')])).toHaveLength(0);
  });

  it('el motivo va en una línea, sin datos personales ni punto final', () => {
    expect(motivoLegible('No se pudo\nenviar a juan@andina.pe.')).toBe(
      'No se pudo enviar a [correo]',
    );
    expect(motivoLegible('  ')).toBe('sin detalle');
  });
});

describe('T-135 (#562): tarea de avisos programados', () => {
  const armar = () => {
    const encolar = vi.fn((_tema: string, _carga: unknown, _opciones?: unknown) =>
      Promise.resolve({ id: '1' }),
    );
    const registrarProcesador = vi.fn();
    const colas = { encolar, registrarProcesador } as unknown as ServicioColas;
    return {
      encolar,
      tarea: new AvisosProgramadosTarea(colas, {} as AvisosProgramadosService),
    };
  };

  it('encola una corrida por cuarto de hora y ninguna de noche', async () => {
    const { tarea, encolar } = armar();
    await tarea.alCorrer(lima('2027-01-12 08:02'));
    await tarea.alCorrer(lima('2027-01-12 08:14'));
    const claves = encolar.mock.calls.map(([tema, , o]) => [tema, o]);
    const esperada = [
      TEMA_AVISOS,
      { claveIdempotencia: `${TEMA_AVISOS}:2027-01-12T13:00:00.000Z` },
    ];
    expect(claves).toEqual([esperada, esperada]);
    await tarea.alCorrer(lima('2027-01-12 21:00'));
    await tarea.alCorrer(lima('2027-01-12 06:59'));
    expect(encolar).toHaveBeenCalledTimes(2);
  });

  it('si la cola falla no detiene el cierre de intentos', async () => {
    const { tarea, encolar } = armar();
    encolar.mockRejectedValueOnce(new Error('sin cola'));
    await expect(tarea.alCorrer(lima('2027-01-12 08:00'))).resolves.toBeUndefined();
  });

  it('los avisos programados están en el catálogo como nuevos y de su rol', () => {
    const roles = (claves: readonly string[]) => [
      ...new Set(
        claves.map((c) => {
          const p = CATALOGO_CORREOS.find((x) => x.clave === c);
          return p?.nueva === true ? p.rol : `falta ${c}`;
        }),
      ),
    ];
    expect(roles(AVISOS_EMPRESA)).toEqual(['supervisor', 'admin_empresa']);
    expect(roles(AVISOS_ASEGURADORA)).toEqual(['admin_aseguradora']);
    expect(roles(AVISOS_PLATAFORMA)).toEqual(['superadmin']);
  });
});
