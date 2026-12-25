import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BullakKayn Coach — Asistente Táctico de Champ Select',
  description:
    'Calculadora táctica local para Kayn en League of Legends: forma óptima, secuencia exacta de ítems, runas y ruta de jungla en vivo.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/bullakkayn.ico', sizes: '16x16 32x32 48x48 64x64 128x128 256x256', type: 'image/x-icon' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/bullakkayn.ico',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0B0F17',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="dark">
      <head>
        <link
          rel="preload"
          href="/fonts/ibm-plex-sans-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preconnect"
          href="https://ddragon.leagueoflegends.com"
          crossOrigin="anonymous"
        />
      </head>
      <body
        style={{ fontFamily: 'var(--font-sans), system-ui, sans-serif' }}
        className="min-h-screen overflow-x-hidden antialiased"
      >
        <a
          href="#main-cockpit"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-sky-400 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950"
        >
          Saltar al panel táctico principal
        </a>
        {children}
      </body>
    </html>
  );
}
