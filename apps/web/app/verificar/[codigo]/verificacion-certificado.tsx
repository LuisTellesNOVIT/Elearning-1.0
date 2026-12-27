'use client';
/**
 * Resultado de la verificación pública (RN-CER-04, CP-CER-03): nombre, curso, emisión y vigencia,
 * sin documento ni otros datos. El revocado se muestra «Revocado», sin vigencia (P-97 #195).
 */
import { Alerta, Etiqueta, LogoAseguradora, PieOperador } from '@novit/ui';
import { CLAVE_MARCA_PREDETERMINADA } from '@novit/reglas';
import { useEffect, useState } from 'react';
import { useMarca, useMarcaDe, useTexto } from '../../../components/marca';
import { tonoCertificado, type Verificacion, verificar } from '../../../lib/certificados';
import { aseguradoraDe } from '../../../lib/marca';
import { fechaCorta } from '../../../lib/cursos';
import estilos from './verificar.module.css';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'ok'; datos: Verificacion }
  | { tipo: 'error'; mensaje: string; noExiste: boolean };

export function VerificacionCertificado({ codigo }: { codigo: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  // T-173 (#626): la marca es la que emitió el certificado, no la que recuerda el navegador.
  useMarcaDe(estado.tipo === 'ok' ? (estado.datos.marca ?? CLAVE_MARCA_PREDETERMINADA) : undefined);
  const m = useMarca();
  const t = useTexto();

  useEffect(() => {
    let vigente = true;
    void verificar(codigo).then((r) => {
      if (!vigente) return;
      if (r.ok) setEstado({ tipo: 'ok', datos: r.datos });
      else setEstado({ tipo: 'error', mensaje: r.error.mensaje, noExiste: r.estado === 404 });
    });
    return () => {
      vigente = false;
    };
  }, [codigo]);

  return (
    <div className={estilos.fondo}>
      <main className={estilos.panel} id="contenido">
        {/* Mientras no se sabe quién lo emitió, su lugar queda vacío. */}
        <div
          style={{
            display: 'contents',
            visibility: estado.tipo === 'cargando' ? 'hidden' : undefined,
          }}
        >
          <LogoAseguradora alto={44} aseguradora={aseguradoraDe(m)} />
          <p className={estilos.antetitulo}>
            {m.nombrePortal.toLocaleUpperCase('es-PE')} · VERIFICACIÓN DE CERTIFICADO
          </p>
        </div>
        <h1 className={estilos.titulo}>Verificación de certificado</h1>
        <p className={estilos.codigo}>
          Código <strong>{codigo}</strong>
        </p>
        {estado.tipo === 'cargando' ? (
          <p role="status" aria-busy="true">
            Verificando el certificado…
          </p>
        ) : null}
        {estado.tipo === 'error' ? (
          <Alerta tono={estado.noExiste ? 'advertencia' : 'error'}>
            {estado.noExiste
              ? 'No encontramos un certificado con este código. Revisa que esté bien escrito.'
              : estado.mensaje}
          </Alerta>
        ) : null}
        {estado.tipo === 'ok' ? (
          <section className={estilos.resultado} aria-labelledby="titulo-resultado">
            <div className={estilos.estado}>
              <h2 id="titulo-resultado" className={estilos.oculto}>
                Resultado
              </h2>
              <Etiqueta tono={tonoCertificado(estado.datos.estado.codigo)}>
                {estado.datos.estado.etiqueta}
              </Etiqueta>
            </div>
            <dl className={estilos.datos}>
              <div>
                <dt>{t('Trabajador')}</dt>
                <dd>{estado.datos.trabajador}</dd>
              </div>
              <div>
                <dt>Curso</dt>
                <dd>{estado.datos.curso}</dd>
              </div>
              <div>
                <dt>Emitido</dt>
                <dd>{fechaCorta(estado.datos.emitido_en)}</dd>
              </div>
              {estado.datos.vence_en ? (
                <div>
                  <dt>Vigente hasta</dt>
                  <dd>{fechaCorta(estado.datos.vence_en)}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}
        <div className={estilos.pie}>
          <PieOperador />
        </div>
      </main>
    </div>
  );
}
