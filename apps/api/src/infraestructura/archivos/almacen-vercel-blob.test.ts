import type * as VercelBlob from '@vercel/blob';
import { BlobNotFoundError, BlobStoreSuspendedError, head } from '@vercel/blob';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SubidasVercelBlob } from '../../cursos/gestion/subidas-firmadas.js';
import { AlmacenVercelBlob } from './almacen-vercel-blob.js';

// Los errores son los del paquete real: imitarlos escondió la falla (T-163 #607).
vi.mock('@vercel/blob', async (original) => ({
  ...(await original<typeof VercelBlob>()),
  head: vi.fn(),
}));

describe('T-163 · archivo que no existe en Vercel Blob', () => {
  beforeEach(() => {
    vi.mocked(head).mockReset();
  });

  it('responde que no existe, para que se pueda subir', async () => {
    vi.mocked(head).mockRejectedValue(new BlobNotFoundError());
    expect(await new AlmacenVercelBlob('t').existe('muestra/a.vtt')).toBe(false);
    expect(await new SubidasVercelBlob('t').tamano('muestra/a.vtt')).toBeNull();
  });

  it('cualquier otra falla del servicio no se confunde con un archivo ausente', async () => {
    vi.mocked(head).mockRejectedValue(new BlobStoreSuspendedError());
    await expect(new AlmacenVercelBlob('t').existe('muestra/a.vtt')).rejects.toThrow();
    await expect(new SubidasVercelBlob('t').tamano('muestra/a.vtt')).rejects.toThrow();
  });
});
