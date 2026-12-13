/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // relative asset paths + HashRouter: dist/ works from any static host or a sub-folder
  base: './',
  test: {
    // only the project's own tests (not scratch files elsewhere in the folder)
    include: ['src/**/*.test.ts'],
  },
})
