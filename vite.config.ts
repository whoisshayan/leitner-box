import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // relative asset paths + HashRouter: dist/ works from any static host or a sub-folder
  base: './',
})
