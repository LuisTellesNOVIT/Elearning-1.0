import { marca, variablesCss } from '@novit/ui';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@novit/ui/estilos.css';
import './globals.css';
import { CargaFuentes } from '../components/carga-fuentes';
import { MarcaDocumento } from '../components/marca';
import { GuionPrecarga } from '../components/precarga-api';
import { RegistroPwa } from '../components/registro-pwa';
import { CSS_FUENTES, GUION_FUENTES } from '../lib/fuentes';
import { CSS_MARCAS, GUION_MARCA } from '../lib/marca';

export const metadata: Metadata = {
  title: 'Escuela de Prevención · NOVIT Learning',
  // Las demás marcas se ponen al abrir (MarcaDocumento, T-173 #626).
  description: 'Plataforma de capacitación en seguridad y salud en el trabajo de FeSeguros.',
  // PWA instalable (HU-T13 #86): el manifiesto lo genera app/manifest.ts.
  applicationName: 'Escuela de Prevención',
  appleWebApp: { capable: true, title: 'Escuela de Prevención', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/iconos/icono-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/iconos/apple-touch-icon.png', sizes: '180x180' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: marca.colores.primario,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // La clase de las fuentes la pone un guion antes de hidratar (lib/fuentes.ts, bug #400).
    <html lang="es-PE" suppressHydrationWarning>
      <head>
        <style>{`:root {\n${variablesCss()}\n}\n${CSS_MARCAS}\n${CSS_FUENTES}`}</style>
        {/* T-173 (#626): la marca se elige antes de pintar (lib/marca.ts). */}
        <script dangerouslySetInnerHTML={{ __html: GUION_MARCA }} />
        {/* Bug #400: en 3G, Roboto se pide recién cuando la pantalla responde (lib/fuentes.ts). */}
        <script dangerouslySetInnerHTML={{ __html: GUION_FUENTES }} />
        {/* Bug #400: precarga de la sesión y de los datos iniciales (lib/precarga.ts). */}
        <GuionPrecarga />
      </head>
      <body>
        {children}
        <MarcaDocumento />
        <RegistroPwa />
        <CargaFuentes />
      </body>
    </html>
  );
}
