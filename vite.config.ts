import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Private Calendar — Premium',
        short_name: 'Private Calendar',
        description: 'Prywatny kalendarz i organizer',
        theme_color: '#171529',
        background_color: '#f8f7fb',
        display: 'standalone',
        lang: 'pl',
        start_url: '/',
        icons: [{ src: '/calendar-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
})
