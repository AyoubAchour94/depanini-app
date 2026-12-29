const preset = require('jest-expo/jest-preset');

const SOURCES = '\\.[jt]sx?$';
const [transformer, options] = preset.transform[SOURCES];

/**
 * jest-expo, with the React Compiler on for app code as in the app
 * (`reactCompiler` in app.config.ts). Without it a test passes on code that the
 * compiler memoises into a stale screen, such as text that reads the language
 * outside a hook. Test files are left alone: the compiler breaks `jest.mock`
 * factories that render components.
 */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['./jest.setup.ts'],
  transform: {
    // Jest takes the first pattern that matches, so this one comes first.
    '\\.test\\.[jt]sx?$': [transformer, options],
    ...preset.transform,
    [SOURCES]: [
      transformer,
      { ...options, caller: { ...options.caller, supportsReactCompiler: true } },
    ],
  },
};
