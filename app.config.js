// `cmakeVersion` '4.1.2' is only needed on Windows, where older CMake/Ninja
// can't handle this project's build paths (CXX1300). EAS Build runs on
// Linux and doesn't have that exact version installed, so pinning it there
// breaks react-native-screens/react-native-worklets' native CMake step.
const isWindows = process.platform === 'win32';

module.exports = ({ config }) => ({
  ...config,
  plugins: (config.plugins ?? []).map((plugin) => {
    if (Array.isArray(plugin) && plugin[0] === 'expo-build-properties' && isWindows) {
      return [
        plugin[0],
        { ...plugin[1], android: { ...plugin[1]?.android, cmakeVersion: '4.1.2' } },
      ];
    }
    return plugin;
  }),
});
