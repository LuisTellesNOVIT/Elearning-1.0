'use client';
import { CampoSeleccion, CampoTexto } from '@novit/ui';
import type { DatosAdmin, ErrorApi } from './api';
import { TIPOS_DOCUMENTO } from './api';

const texto = (valor: FormDataEntryValue | null): string =>
  typeof valor === 'string' ? valor.trim() : '';
const vacioANulo = (valor: FormDataEntryValue | null): string | null => {
  const t = texto(valor);
  return t === '' ? null : t;
};

/** Lee los datos del admin del formulario (campos con `prefijo`, p. ej. «admin_»). */
export function leerAdmin(datos: FormData, prefijo = ''): DatosAdmin {
  return {
    tipo_documento: texto(datos.get(`${prefijo}tipo_documento`)),
    nro_documento: texto(datos.get(`${prefijo}nro_documento`)),
    nombres: texto(datos.get(`${prefijo}nombres`)),
    apellido_paterno: texto(datos.get(`${prefijo}apellido_paterno`)),
    apellido_materno: vacioANulo(datos.get(`${prefijo}apellido_materno`)),
    email: vacioANulo(datos.get(`${prefijo}email`)),
    celular: vacioANulo(datos.get(`${prefijo}celular`)),
  };
}

/**
 * Datos del admin inicial (RN-ORG-08): los mismos en «+ Crear cliente» y en «Nombrar admin»
 * (P-156 #320). `campoApi` es el prefijo con el que la API devuelve los errores («admin.» en el alta).
 */
export function CamposAdmin({
  error,
  prefijo = '',
  campoApi = '',
}: {
  error: ErrorApi | null;
  prefijo?: string;
  campoApi?: string;
}) {
  const campo = (nombre: string) => error?.campo(`${campoApi}${nombre}`) ?? null;
  return (
    <div className="usuarios-rejilla">
      <CampoSeleccion
        name={`${prefijo}tipo_documento`}
        etiqueta="Tipo de documento"
        opciones={TIPOS_DOCUMENTO}
        defaultValue="dni"
        required
        error={campo('tipo_documento')}
      />
      <CampoTexto
        name={`${prefijo}nro_documento`}
        etiqueta="Número de documento"
        autoComplete="off"
        required
        error={campo('nro_documento')}
      />
      <CampoTexto
        name={`${prefijo}nombres`}
        etiqueta="Nombres"
        autoComplete="off"
        required
        error={campo('nombres')}
      />
      <CampoTexto
        name={`${prefijo}apellido_paterno`}
        etiqueta="Apellido paterno"
        autoComplete="off"
        required
        error={campo('apellido_paterno')}
      />
      <CampoTexto
        name={`${prefijo}apellido_materno`}
        etiqueta="Apellido materno"
        autoComplete="off"
        ayuda="Opcional."
        error={campo('apellido_materno')}
      />
      <CampoTexto
        name={`${prefijo}email`}
        type="email"
        etiqueta="Correo"
        autoComplete="off"
        required
        ayuda="La invitación se envía a este correo."
        error={campo('email')}
      />
      <CampoTexto
        name={`${prefijo}celular`}
        type="tel"
        etiqueta="Celular"
        inputMode="numeric"
        autoComplete="off"
        ayuda="Opcional. 9 dígitos."
        error={campo('celular')}
      />
    </div>
  );
}
