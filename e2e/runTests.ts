// e2e/runTests.ts
import { runTests } from '@vscode/test-electron'
import * as path from 'path'

async function main() {
  // At runtime __dirname = <project-root>/out/e2e/
  const extensionDevelopmentPath = path.resolve(__dirname, '../..')
  const extensionTestsPath = path.resolve(__dirname, 'extension.test')
  const testWorkspace = path.resolve(__dirname, '../../e2e/fixtures/workspace')

  await runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    launchArgs: [
      testWorkspace,
      '--disable-extensions',
    ],
  })
}

main().catch(err => {
  console.error('E2E runner failed:', err)
  process.exit(1)
})
