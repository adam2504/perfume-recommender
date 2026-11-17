import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // "@/..." points to src/, same as the tsconfig paths (used by shadcn imports).
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
})
