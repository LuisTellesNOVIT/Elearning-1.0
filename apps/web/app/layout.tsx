import { marca, variablesCss } from '@novit/ui';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@novit/ui/estilos.css';
import './globals.css';
import { RegistroPwa } from '../components/registro-pwa';

export const metadata: Metadata = {
  title: 'Escuela de Prevención · NOVIT Learning',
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
    <html lang="es-PE">
      <head>
        <style>{`:root {\n${variablesCss()}\n}`}</style>
      </head>
      <body>
        {children}
        <RegistroPwa />
      </body>
    </html>
  );
}
