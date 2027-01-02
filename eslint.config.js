import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

/**
 * Layering (HANDOFF §3). Dependencies point one way only:
 *
 *   engine ← analytics ← playback / trading / training / persistence ← state ← chart ← ui
 *
 * Each zone says: files in `target` may not import from `from` (minus `except`,
 * which is relative to `from`).
 */
const tier3 = ['playback', 'trading', 'training', 'persistence'];
const layerZones = [
  {
    target: './src/engine',
    from: './src',
    except: ['./engine'],
    message: 'engine is the bottom layer: it may import only from src/engine.',
  },
  {
    target: './src/analytics',
    from: './src',
    except: ['./engine', './analytics'],
    message: 'analytics may import only from src/engine.',
  },
  ...tier3.map((dir) => ({
    target: `./src/${dir}`,
    from: ['./src/state', './src/chart', './src/ui'],
    message: `${dir} may not import from state, chart or ui.`,
  })),
  {
    target: './src/state',
    from: ['./src/chart', './src/ui'],
    message: 'state may not import from chart or ui.',
  },
  {
    target: './src/chart',
    from: './src/ui',
    message: 'chart may not import from ui.',
  },
];

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      import: importPlugin,
      'react-hooks': reactHooks,
    },
    settings: {
      'import/resolver': {
        typescript: { project: './tsconfig.test.json' },
      },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'import/no-restricted-paths': ['error', { zones: layerZones }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
