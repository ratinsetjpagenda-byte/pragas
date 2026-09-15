import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Em dev o Vite repassa /api para a API: mesma origem, sem CORS,
// e o cookie httpOnly SameSite=Strict funciona igual a produção (onde o nginx faz esse papel).
const alvoApi = process.env.API_PROXY ?? 'http://127.0.0.1:3333';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': { target: alvoApi, changeOrigin: false } },
  },
  // `vite preview` serve o build de produção com o mesmo proxy — usado nos testes de ponta a ponta.
  preview: {
    port: 4173,
    proxy: { '/api': { target: alvoApi, changeOrigin: false } },
  },
  build: { sourcemap: false, target: 'es2022' },
});
