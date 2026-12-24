const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  // Empty catch blocks are allowed: they mark optional features that may be missing.
  {
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    files: ['app.js', 'theme.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, PTO: 'readonly' } },
  },
  { files: ['sw.js'], languageOptions: { sourceType: 'script', globals: globals.serviceworker } },
  {
    files: ['pto-core.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals['shared-node-browser'], module: 'writable' },
    },
  },
  {
    files: ['*.config.js', 'tests/**', 'e2e/**', 'scripts/**'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } },
  },
];
