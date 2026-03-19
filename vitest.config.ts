import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@threadbase/core': path.resolve(__dirname, './packages/threadbase-core/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'src/core/**/*.test.ts',
      'src/services/**/*.test.ts',
      'src/providers/**/*.test.ts',
      'src/webview/**/*.test.ts',
      'packages/threadbase-core/src/**/*.test.ts',
    ],
    exclude: ['src/webview-ui/**'],
  },
})
