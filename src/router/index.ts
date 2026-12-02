import type { Plugin } from 'vue';

// Quasar's entry template unconditionally imports a router plugin and calls app.use(router).
// This single-page app has no routes, so provide a no-op plugin instead of bundling vue-router.
const noopRouterPlugin: Plugin = {
  install() {
    // no-op
  },
};

export default () => noopRouterPlugin;
