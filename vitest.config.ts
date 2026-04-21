import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/core/**/*.test.ts',
      'src/services/**/*.test.ts',
      'src/providers/**/*.test.ts',
      'src/webview/**/*.test.ts',
    ],
    exclude: ['src/webview-ui/**'],
  },
})
