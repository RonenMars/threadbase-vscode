import { defineConfig } from '@playwright/experimental-ct-react'

export default defineConfig({
  testDir: './components',
  snapshotDir: './snapshots',
  snapshotPathTemplate: '{snapshotDir}/{testFilePath}/{arg}{ext}',
  timeout: 15_000,
  use: {
    ctPort: 3100,
    ctTemplateDir: '.',
    viewport: { width: 400, height: 700 },
    ctViteConfig: {},
  },
})
