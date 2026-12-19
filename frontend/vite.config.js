import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const { API_TARGET: target, WEB_PORT } = loadEnv(mode, '.', ['API_TARGET', 'WEB_PORT'])
  const server = {
    port: Number(WEB_PORT),
    host: '127.0.0.1',
    strictPort: true,
    proxy: { '/api': { target }, '/socket.io': { target, ws: true } },
  }
  return { plugins: [react()], server, preview: server }
})
