/*
Copyright 2024 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    https://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**'],
  },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      // Google JavaScript style essentials (formerly eslint-config-google).
      'indent': ['error', 2, {
        CallExpression: {arguments: 2},
        FunctionDeclaration: {body: 1, parameters: 2},
        FunctionExpression: {body: 1, parameters: 2},
        MemberExpression: 2,
        ObjectExpression: 1,
        SwitchCase: 1,
        ignoredNodes: ['ConditionalExpression'],
      }],
      'quotes': ['error', 'single', {avoidEscape: true}],
      'semi': ['error', 'always'],
      'comma-dangle': ['error', 'always-multiline'],
      'max-len': ['error', {code: 80, ignoreUrls: true}],
      'no-var': 'error',
      'prefer-const': 'error',
      'eol-last': 'error',
      'object-curly-spacing': ['error', 'never'],
    },
  },
];
