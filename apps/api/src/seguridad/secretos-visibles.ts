/**
 * RN-SEG-11: las credenciales de las integraciones se muestran enmascaradas (••••) y «Mostrar»
 * exige un 2FA de hace menos de 10 minutos y queda auditado. Estas funciones son la base que usará
 * la consola de integraciones (HU-S04, #75); el momento del último 2FA lo pone en la sesión el
 * inicio de sesión (HU-T01, #59).
 */
export const MASCARA_SECRETO = '••••';

/** Vigencia del 2FA para revelar un secreto: menos de 10 minutos (RN-SEG-11). */
export const VIGENCIA_2FA_REVELAR_MS = 10 * 60 * 1000;

/** Reemplaza cada secreto por la máscara; un secreto vacío o ausente queda nulo. */
export function enmascararSecretos(
  secretos: Readonly<Record<string, string | null | undefined>>,
): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(secretos).map(([clave, valor]) => [
      clave,
      valor === null || valor === undefined || valor === '' ? null : MASCARA_SECRETO,
    ]),
  );
}

/** ¿El último 2FA de la sesión es de hace menos de 10 minutos? Sin 2FA o con fecha futura, no. */
export function dosPasosEsReciente(
  verificadoEn: Date | string | null | undefined,
  ahora: Date = new Date(),
): boolean {
  if (verificadoEn === null || verificadoEn === undefined) return false;
  const momento = new Date(verificadoEn).getTime();
  if (Number.isNaN(momento)) return false;
  const transcurrido = ahora.getTime() - momento;
  return transcurrido >= 0 && transcurrido < VIGENCIA_2FA_REVELAR_MS;
}
