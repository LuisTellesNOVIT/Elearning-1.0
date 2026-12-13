import { variablesCss } from '@novit/ui';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@novit/ui/estilos.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Escuela de Prevención · NOVIT Learning',
  description: 'Plataforma de capacitación en seguridad y salud en el trabajo de FeSeguros.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-PE">
      <head>
        <style>{`:root {\n${variablesCss()}\n}`}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
