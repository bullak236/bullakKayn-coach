import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BullakKayn Coach',
    short_name: 'BullakKayn',
    description:
      'Asistente táctico local de Draft, Build Ordenada, Habilidades y Pathing para Kayn.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0B0F17',
    theme_color: '#0B0F17',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/bullakkayn.ico',
        sizes: '16x16 32x32 48x48 64x64 128x128 256x256',
        type: 'image/x-icon',
      },
    ],
  };
}
