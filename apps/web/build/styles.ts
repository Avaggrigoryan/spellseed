import type { Plugin } from 'vite';

const LAYERS = '@layer reset, tokens, base, ui, screens;\n';

/**
 * Every stylesheet states the order of the layers. The build splits the styles into files of its own choosing, and the
 * first one to arrive decides.
 */
export function layerOrder(): Plugin {
  return {
    name: 'spellseed-layer-order',
    enforce: 'pre',
    transform: (code, id) => (id.endsWith('.css') ? { code: LAYERS + code, map: null } : undefined),
  };
}

/** While developing, Vite puts styles into the page itself, which the content policy of the real thing forbids. */
export function allowDevStyles(): Plugin {
  return {
    name: 'spellseed-dev-styles',
    apply: 'serve',
    transformIndexHtml: (html, { server }) => (server ? html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'") : html),
  };
}
