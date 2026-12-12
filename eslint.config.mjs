import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig({
  files: ['{admin-web,public,batch}/src/**/*.ts', 'neon.ts', 'eslint.config.mjs'],
  rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  extends: [js.configs.recommended, ...tseslint.configs.recommended],
});
