import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// L'interfaccia si costruisce in app/dist; il Worker la serve come asset statici (wrangler.jsonc).
export default defineConfig({ root: 'app', plugins: [react()], build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' } });
