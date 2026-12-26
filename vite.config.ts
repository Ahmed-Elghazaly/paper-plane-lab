import { defineConfig, type Plugin } from 'vite';

/** The preview runs inside a host frame with its own policy; ours would block the host's scripts. */
function dropOwnCsp(): Plugin {
  return {
    name: 'drop-own-csp',
    transformIndexHtml: (html) =>
      html.replace(
        /\s*<!--\s*Nothing this page loads[\s\S]*?-->\s*<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/,
        '',
      ),
  };
}

/**
 * `npm run build` makes the app in dist/.
 * `npm run build:artifact` makes a copy in dist-artifact/ for hosting inside a sandboxed
 * frame (such as a Claude artifact): relative paths and without the page's own CSP.
 */
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    plugins: artifact ? [dropOwnCsp()] : [],
    preview: { cors: true },
    worker: { format: 'es' },
    build: {
      target: 'es2022',
      sourcemap: !artifact,
      outDir: artifact ? 'dist-artifact' : 'dist',
      chunkSizeWarningLimit: 900,
    },
  };
});
