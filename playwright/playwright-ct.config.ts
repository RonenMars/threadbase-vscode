import { defineConfig } from '@playwright/experimental-ct-react'
import path from 'path'

export default defineConfig({
  testDir: './components',
  snapshotDir: './snapshots',
  snapshotPathTemplate: '{snapshotDir}/{testFilePath}/{arg}{ext}',
  timeout: 15_000,
  use: {
    ctPort: 3100,
    ctTemplateDir: '.',
    viewport: { width: 400, height: 700 },
    ctViteConfig: {
      resolve: {
        alias: {
          '@threadbase/core': path.resolve(__dirname, '../packages/threadbase-core/src/index.ts'),
        },
      },
    },
  },
})
