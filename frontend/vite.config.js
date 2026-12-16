import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const appHost = (() => {
    try { return new URL(env.APP_BASE_URL || 'https://manly-fastness-fastball.ngrok-free.dev').hostname }
    catch { return 'manly-fastness-fastball.ngrok-free.dev' }
  })()
  const allowedHosts = [...new Set([
    appHost,
    ...(env.MORROW_VITE_ALLOWED_HOSTS || '').split(',').map((host) => host.trim()).filter(Boolean),
  ])]

  return {
    plugins: [tailwindcss(), react()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
          configure: (proxy, _options) => {
            proxy.on('error', (err, _req, res) => {
              if (!res.headersSent) {
                res.writeHead(503, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                  detail: 'Morrow backend (http://localhost:8000) is not running. Start it first, then try again.'
                }));
              }
            });
          },
        },
        // Instagram's media container fetches image_url from the public web.
        // Serve local uploads through the configured HTTPS tunnel as the app.
        '/uploads': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
  }
})
