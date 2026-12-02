import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

function embeddedSolverWasm() {
  const require = createRequire(import.meta.url);
  return {
    name: 'embedded-highs-wasm',
    resolveId(id: string) { if (id === 'virtual:highs-wasm') return '\0highs-wasm'; },
    load(id: string) {
      if (id === '\0highs-wasm') return `export default ${JSON.stringify(readFileSync(require.resolve('highs/runtime')).toString('base64'))};`;
    },
  };
}

export default defineConfig({
  plugins: [react(), embeddedSolverWasm(), {
    name: 'local-app-content-security-policy',
    apply: 'build',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'",
      }, injectTo: 'head-prepend' }];
    },
  }],
  base: './',
  define: { __BROWSER_BUILD__: 'true' },
  worker: { plugins: () => [embeddedSolverWasm()] },
  server: { watch: { ignored: ['**/release/**', '**/third_party/**'] } },
});
