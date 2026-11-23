/** Préréglage Expo unique — le TypeScript est transpilé par Babel (Metro). */
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
