import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Load all variables (not only VITE_) for dev-server settings; only VITE_ ones reach the bundle.
  const env = loadEnv(mode, process.cwd(), '');
  const apiProxyTarget =
    process.env.API_PROXY_TARGET ||
    env.API_PROXY_TARGET ||
    'https://jwellery-backend-theta.vercel.app';
  const isLoopbackTarget = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(apiProxyTarget);

  return {
    plugins: [react()],
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        '/api': { target: apiProxyTarget, changeOrigin: !isLoopbackTarget },
      },
    },
    preview: {
      port: 4174,
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      sourcemap: mode !== 'production',
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/tests/setup.js'],
      include: ['src/**/*.test.{js,jsx}'],
      css: { modules: { classNameStrategy: 'non-scoped' } },
      restoreMocks: true,
    },
  };
});
