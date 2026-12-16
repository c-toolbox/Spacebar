import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import { reactLint } from '@openspace/shared-configs/eslint/react';

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [reactLint, reactHooks.configs.flat.recommended]
  }
]);
