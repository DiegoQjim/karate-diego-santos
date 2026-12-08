import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Caminhos relativos: o app também roda via file:// no Electron
  // (e continua funcionando na Vercel).
  base: './',
})
