import js from '@eslint/js'
import globals from 'globals'
import hooks from 'eslint-plugin-react-hooks'
import react from 'eslint-plugin-react'
export default [
  js.configs.recommended,
  {
    files: ['scripts/*.js', 'checks/*.mjs'],
    languageOptions: { globals: { ...globals.node, document: 'readonly', innerWidth: 'readonly' } },
  },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': hooks, react },
    rules: {
      ...hooks.configs.recommended.rules,
      'react/jsx-uses-vars': 'error',
      'react/jsx-key': 'error',
    },
  },
]
