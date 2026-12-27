import { CLAVE_MARCA_PREDETERMINADA } from '@novit/reglas';

/**
 * T-173 (#626): si la base tiene una sola aseguradora activa y no es la predeterminada (en producción
 * existe una sola), `/ingresar` lleva a su login. Lo resuelve el servidor: la pantalla de ingreso no
 * llama a la API antes de «Ingresar» (CP-SEG-02). Con varias, o si la API no responde, null.
 */
export async function rutaMarcaUnica(conocidas: readonly string[]): Promise<string | null> {
  try {
    const r = await fetch(`${process.env.API_URL ?? 'http://localhost:4000'}/v1/marcas`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return null;
    const marcas = (await r.json()) as { clave: string }[];
    const clave = marcas.length === 1 ? marcas[0]?.clave : undefined;
    return clave !== undefined &&
      clave !== CLAVE_MARCA_PREDETERMINADA &&
      conocidas.includes(clave)
      ? `/${clave}/ingresar`
      : null;
  } catch {
    return null;
  }
}
