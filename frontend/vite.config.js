import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'POS Hierros',
        short_name: 'POS',
        theme_color: '#1e40af',
        background_color: '#ffffff',
        display: 'standalone',
        icons: []
      },
      workbox: { globPatterns: ['**/*.{js,css,html,ico,png,svg}'] }
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: { '/api': 'http://localhost:3000' }
  }
});
