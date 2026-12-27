'use client';
/**
 * Personalización del portal (HU-A13, #83; DF §5.13; prototipo: Admin corporativo →
 * «Personalización del portal»).
 *
 * RN-ORG-07: la empresa solo cambia su logo y el nombre visible de su portal. Los colores, el logo
 * y el nombre «Escuela de Prevención» los define la aseguradora, así que la pantalla no ofrece los
 * controles de color, tipografía, imagen de inicio ni plantillas del prototipo. RN-ORG-06: nota
 * mínima, vigencia del certificado y días de alerta. La vista previa usa la misma marca del menú.
 */
import { LIMITES_EMPRESA, LIMITES_LOGO } from '@novit/reglas';
import { Alerta, Boton, CampoTexto, Cargando, MarcaPortal, Silueta, Tarjeta } from '@novit/ui';
import { useMarca, useTexto } from '../../../components/marca';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { type AccionesPortal, PortalConSesion } from '../../../components/portal-con-sesion';
import { aseguradoraDe } from '../../../lib/marca';
import {
  type CambiosEmpresa,
  type EmpresaConfiguracion,
  ErrorApi,
  guardarEmpresa,
  leerEmpresa,
  revisarLogo,
  subirLogo,
} from './api';
import estilos from './personalizacion.module.css';

export function PantallaPersonalizacion({
  empresaId = null,
  encabezado = null,
}: {
  /**
   * Empresa que abre la consola de clientes (T-72 #413, decisión de #45): el admin de aseguradora y
   * el superadmin cambian los parámetros y el nombre del portal y pueden quitar el logo, pero no lo
   * suben (P-141 #269: POST /recursos/subidas es solo AE SA). null en el portal admin.
   */
  empresaId?: string | null;
  /** Encabezado de la consola (volver al cliente y su razón social). */
  encabezado?: ReactNode;
} = {}) {
  const enConsola = empresaId !== null;
  return (
    <PortalConSesion
      portal={enConsola ? 'consola' : 'admin'}
      titulo={enConsola ? 'Personalización' : 'Personalización del portal'}
    >
      {(perfil, acciones) => (
        <>
          {encabezado}
          <ContenidoPersonalizacion
            empresaId={empresaId ?? perfil.empresa?.id ?? null}
            enConsola={enConsola}
            acciones={acciones}
          />
        </>
      )}
    </PortalConSesion>
  );
}

type Logo =
  { tipo: 'actual' } | { tipo: 'nuevo'; recursoId: string; vista: string } | { tipo: 'quitado' };

interface Formulario {
  nombre_portal: string;
  nota_minima: string;
  vigencia_certificado_meses: string;
  alerta_vencimiento_dias: string;
}

type Campo = keyof Formulario | 'logo';

const formularioDe = (e: EmpresaConfiguracion): Formulario => ({
  nombre_portal: e.nombre_portal ?? '',
  nota_minima: e.nota_minima.toFixed(1),
  vigencia_certificado_meses: String(e.vigencia_certificado_meses),
  alerta_vencimiento_dias: String(e.alerta_vencimiento_dias),
});

/** Número si se puede leer (acepta coma decimal); si no, el texto, para que la API diga el error. */
const numero = (texto: string): number | string => {
  const limpio = texto.trim().replace(',', '.');
  const n = Number(limpio);
  return limpio === '' || !Number.isFinite(n) ? texto : n;
};

function ContenidoPersonalizacion({
  empresaId,
  enConsola,
  acciones,
}: {
  empresaId: string | null;
  enConsola: boolean;
  acciones: AccionesPortal;
}) {
  const tx = useTexto();
  const aseguradora = aseguradoraDe(useMarca());
  const [empresa, setEmpresa] = useState<EmpresaConfiguracion | null>(null);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [logo, setLogo] = useState<Logo>({ tipo: 'actual' });
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({});
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const idLogo = useId();

  useEffect(() => {
    if (empresaId === null) return;
    let vigente = true;
    leerEmpresa(empresaId).then(
      (e) => {
        if (!vigente) return;
        setEmpresa(e);
        setFormulario(formularioDe(e));
      },
      (e: unknown) => {
        if (vigente) setErrorCarga(e instanceof ErrorApi ? e.message : 'No se pudo cargar.');
      },
    );
    return () => {
      vigente = false;
    };
  }, [empresaId]);

  if (empresaId === null) {
    return <Alerta tono="error">{tx('Tu cuenta no pertenece a una empresa.')}</Alerta>;
  }
  if (errorCarga !== null) return <Alerta tono="error">{errorCarga}</Alerta>;
  if (empresa === null || formulario === null) {
    return (
      <Cargando texto="Cargando…">
        <Silueta forma="bloque" alto={56} />
        <Silueta lineas={3} />
      </Cargando>
    );
  }

  const cambiar = (campo: keyof Formulario, valor: string) => {
    setFormulario({ ...formulario, [campo]: valor });
    setErrores({ ...errores, [campo]: undefined });
  };

  async function elegirLogo(archivo: File | undefined) {
    if (archivo === undefined) return;
    const problema = revisarLogo(archivo);
    if (problema !== null) {
      setErrores((e) => ({ ...e, logo: problema }));
      return;
    }
    setSubiendo(true);
    setErrores((e) => ({ ...e, logo: undefined }));
    try {
      const recursoId = await subirLogo(archivo);
      setLogo({ tipo: 'nuevo', recursoId, vista: URL.createObjectURL(archivo) });
    } catch (e) {
      setErrores((actual) => ({
        ...actual,
        logo:
          e instanceof ErrorApi ? (e.campos[0]?.mensaje ?? e.message) : 'No se pudo subir el logo.',
      }));
    } finally {
      setSubiendo(false);
    }
  }

  async function guardar(evento: { preventDefault: () => void }) {
    evento.preventDefault();
    if (empresa === null || formulario === null) return;
    const cambios: CambiosEmpresa = {
      nombre_portal: formulario.nombre_portal,
      nota_minima: numero(formulario.nota_minima) as number,
      vigencia_certificado_meses: numero(formulario.vigencia_certificado_meses) as number,
      alerta_vencimiento_dias: numero(formulario.alerta_vencimiento_dias) as number,
      ...(logo.tipo === 'nuevo' ? { logo_recurso_id: logo.recursoId } : {}),
      ...(logo.tipo === 'quitado' ? { logo_recurso_id: null } : {}),
    };
    setGuardando(true);
    setAviso(null);
    try {
      const e = await guardarEmpresa(empresa.id, cambios);
      setEmpresa(e);
      setFormulario(formularioDe(e));
      setLogo({ tipo: 'actual' });
      setErrores({});
      // En la consola la cabecera es la de la aseguradora: no cambia con la empresa del cliente.
      if (!enConsola) {
        acciones.actualizarEmpresa({
          id: e.id,
          razon_social: e.razon_social,
          nombre_portal: e.nombre_portal,
          logo_url: e.logo_url,
        });
      }
      setAviso({ tono: 'exito', texto: 'Se guardaron los cambios.' });
    } catch (e) {
      if (e instanceof ErrorApi && e.campos.length > 0) {
        const porCampo: Partial<Record<Campo, string>> = {};
        for (const c of e.campos) {
          const campo = c.campo === 'logo_recurso_id' ? 'logo' : (c.campo as Campo);
          porCampo[campo] ??= c.mensaje;
        }
        setErrores(porCampo);
        setAviso({
          tono: 'error',
          texto: 'Revisa los campos marcados. No se guardó ningún cambio.',
        });
      } else {
        setAviso({
          tono: 'error',
          texto: e instanceof ErrorApi ? e.message : 'No se pudieron guardar los cambios.',
        });
      }
    } finally {
      setGuardando(false);
    }
  }

  const logoVista =
    logo.tipo === 'nuevo' ? logo.vista : logo.tipo === 'quitado' ? null : empresa.logo_url;
  const vistaPrevia = {
    razon_social: empresa.razon_social,
    nombre_portal: formulario.nombre_portal,
    logo_url: logoVista,
  };

  return (
    <form className={estilos.pantalla} onSubmit={(e) => void guardar(e)} noValidate>
      <div className={estilos.columna}>
        {aviso ? (
          <Alerta tono={aviso.tono} role={aviso.tono === 'error' ? 'alert' : 'status'}>
            {aviso.texto}
          </Alerta>
        ) : null}

        <Tarjeta titulo="Identidad del portal">
          <div className={estilos.campos}>
            <CampoTexto
              etiqueta="Nombre visible del portal"
              value={formulario.nombre_portal}
              maxLength={LIMITES_EMPRESA.nombrePortalMaximo}
              ayuda={`Hasta ${LIMITES_EMPRESA.nombrePortalMaximo} caracteres. Se muestra bajo «${tx('Escuela de Prevención')}». Si lo dejas vacío, se muestra la razón social.`}
              error={errores.nombre_portal}
              onChange={(e) => {
                cambiar('nombre_portal', e.target.value);
              }}
            />

            <div className={estilos.logo}>
              <span className="fs-campo__etiqueta" id={`${idLogo}-etiqueta`}>
                {tx('Logo de la empresa')}
              </span>
              <div className={estilos.logoFila}>
                <div className={estilos.logoMarco}>
                  {logoVista ? (
                    // URL firmada de 15 minutos o blob local: next/image no puede optimizarla.
                    // eslint-disable-next-line @next/next/no-img-element -- ver comentario anterior
                    <img src={logoVista} alt={`Logo de ${empresa.razon_social}`} />
                  ) : (
                    <span>Sin logo</span>
                  )}
                </div>
                <div className={estilos.logoAcciones}>
                  {enConsola ? null : (
                    <>
                      <label htmlFor={idLogo} className={estilos.botonArchivo}>
                        {subiendo ? 'Subiendo…' : logoVista ? 'Cambiar logo' : 'Subir logo'}
                      </label>
                      <input
                        id={idLogo}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className={estilos.oculto}
                        aria-labelledby={`${idLogo}-etiqueta`}
                        aria-describedby={`${idLogo}-ayuda${errores.logo ? ` ${idLogo}-error` : ''}`}
                        disabled={subiendo}
                        onChange={(e) => {
                          void elegirLogo(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </>
                  )}
                  {logoVista ? (
                    <Boton
                      type="button"
                      variante="texto"
                      disabled={subiendo}
                      onClick={() => {
                        setLogo({ tipo: 'quitado' });
                        setErrores({ ...errores, logo: undefined });
                      }}
                    >
                      Quitar logo
                    </Boton>
                  ) : null}
                </div>
              </div>
              <p id={`${idLogo}-ayuda`} className="fs-campo__ayuda">
                {enConsola ? (
                  tx('El logo lo sube la empresa desde su portal. Aquí solo se puede quitar.')
                ) : (
                  <>
                    PNG, JPG o WebP de hasta {LIMITES_LOGO.bytes / 1024 / 1024} MB y de{' '}
                    {LIMITES_LOGO.ladoMinimo} a {LIMITES_LOGO.ladoMaximo.toLocaleString('en-US')}{' '}
                    píxeles por lado. {tx('Se muestra a la derecha del logo de FeSeguros.')}
                  </>
                )}
              </p>
              {errores.logo ? (
                <p id={`${idLogo}-error`} className="fs-campo__error" role="alert">
                  {errores.logo}
                </p>
              ) : null}
            </div>

            <p className={estilos.nota}>
              {tx(
                'Los colores, el logo y el nombre «Escuela de Prevención» los define FeSeguros y no se cambian desde aquí.',
              )}
            </p>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Evaluación y certificados">
          <div className={estilos.parametros}>
            <CampoTexto
              etiqueta="Nota mínima aprobatoria"
              inputMode="decimal"
              value={formulario.nota_minima}
              ayuda="De 11.0 a 20.0. Vale para las matrículas nuevas."
              error={errores.nota_minima}
              onChange={(e) => {
                cambiar('nota_minima', e.target.value);
              }}
            />
            <CampoTexto
              etiqueta="Vigencia del certificado (meses)"
              inputMode="numeric"
              value={formulario.vigencia_certificado_meses}
              ayuda="De 6 a 36 meses."
              error={errores.vigencia_certificado_meses}
              onChange={(e) => {
                cambiar('vigencia_certificado_meses', e.target.value);
              }}
            />
            <CampoTexto
              etiqueta="Días de alerta antes del vencimiento"
              inputMode="numeric"
              value={formulario.alerta_vencimiento_dias}
              ayuda="De 7 a 90 días."
              error={errores.alerta_vencimiento_dias}
              onChange={(e) => {
                cambiar('alerta_vencimiento_dias', e.target.value);
              }}
            />
          </div>
        </Tarjeta>

        <Boton type="submit" disabled={guardando || subiendo}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </Boton>
      </div>

      <aside className={estilos.vista} aria-labelledby="vista-previa">
        <h2 id="vista-previa" className={estilos.vistaTitulo}>
          Vista previa
        </h2>
        <div className={estilos.vistaMarco} data-testid="vista-previa-marca">
          <MarcaPortal portal="admin" empresa={vistaPrevia} aseguradora={aseguradora} />
        </div>
        <p className={estilos.vistaNota}>
          {enConsola
            ? tx('Así se verá la cabecera del portal de la empresa.')
            : tx('Así se verá la cabecera del portal de tu empresa.')}
        </p>
      </aside>
    </form>
  );
}
