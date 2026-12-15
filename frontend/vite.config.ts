import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development, /api/* is forwarded to the FastAPI server so the browser
// never needs CORS. Override the target with API_PROXY_TARGET if needed.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
