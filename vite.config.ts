import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Im Dev-Modus API-Aufrufe an den WLAN-Server (npm run serve) weiterreichen.
    proxy: {
      '/api': {
        target: 'http://localhost:5180',
        // Host unverändert lassen: der Server prüft, dass Origin und Host zusammenpassen.
        changeOrigin: false,
        configure: (proxy) => {
          // Server-Sent Events nicht puffern.
          proxy.on('proxyRes', (res) => {
            if ((res.headers['content-type'] ?? '').includes('text/event-stream')) {
              res.headers['cache-control'] = 'no-cache, no-transform'
              res.headers['x-accel-buffering'] = 'no'
            }
          })
        },
      },
    },
  },
})
