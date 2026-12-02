/* eslint-env node */

const { configure } = require('quasar/wrappers');

module.exports = configure(function () {
  return {
    boot: [],

    css: [],

    extras: ['roboto-font', 'material-icons'],

    build: {
      target: {
        browser: ['es2019', 'edge88', 'firefox78', 'chrome87', 'safari14.1'],
        node: 'node20',
      },

      vueRouterMode: 'hash',
      publicPath: '/clockin-scheduler',

      vitePlugins: [
        [
          'vite-plugin-checker',
          {
            vueTsc: {
              tsconfigPath: 'tsconfig.vue-tsc.json',
            },
            eslint: {
              lintCommand: 'eslint --ext .js,.ts,.mjs,.cjs,.vue ./',
            },
          },
          { server: false },
        ],
      ],
    },

    devServer: {
      open: true,
    },

    framework: {
      config: {},
      lang: 'zh-CN',
      plugins: ['Notify'],
    },

    animations: [],

    pwa: {
      workboxMode: 'generateSW',
      injectPwaMetaTags: true,
      swFilename: 'sw.js',
      manifestFilename: 'manifest.json',
      useCredentialsForManifestTag: false,
    },
  };
});
