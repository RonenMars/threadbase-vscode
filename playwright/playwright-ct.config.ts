import { defineConfig } from '@playwright/experimental-ct-react'
import path from 'path'

export default defineConfig({
  testDir: './playwright/components',
  snapshotDir: './playwright/snapshots',
  snapshotPathTemplate: '{snapshotDir}/{testFilePath}/{arg}{ext}',
  timeout: 15_000,
  use: {
    ctPort: 3100,
    viewport: { width: 400, height: 700 },
    ctViteConfig: {
      resolve: {
        alias: {
          '@threadbase/core': path.resolve(__dirname, './packages/threadbase-core/src/index.ts'),
        },
      },
    },
  },
})
