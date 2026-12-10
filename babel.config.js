/**
 * Shared Babel config for Metro and Jest.
 *
 * `babel-preset-expo` is what Metro uses by default; declaring it explicitly
 * means Jest compiles the sources the same way the bundler does, so a test
 * cannot pass against differently-transformed code.
 */
module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: [['babel-preset-expo', { jsxRuntime: 'automatic' }]],
  };
};
