// e2e/extension.test.ts
import * as vscode from 'vscode'
import * as assert from 'assert'

async function waitForActivation(ms = 3000): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function getWebviewTabs(): vscode.Tab[] {
  return vscode.window.tabGroups.all
    .flatMap(g => g.tabs)
    .filter(t => t.input instanceof vscode.TabInputWebview)
}

async function waitForWebviewTab(maxMs = 5000): Promise<vscode.Tab | undefined> {
  const start = Date.now()
  while (Date.now() - start < maxMs) {
    const tabs = getWebviewTabs()
    if (tabs.length > 0) return tabs[0]
    await new Promise(r => setTimeout(r, 200))
  }
  return undefined
}

suite('Unified Panel E2E Smoke Tests', function () {
  this.timeout(30_000)

  suiteSetup(async () => {
    await waitForActivation()
  })

  setup(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors')
    // Poll until all webview tabs are closed (not just a fixed delay)
    const deadline = Date.now() + 3000
    while (Date.now() < deadline) {
      if (getWebviewTabs().length === 0) break
      await new Promise(r => setTimeout(r, 200))
    }
  })

  teardown(async () => {
    // Restore default config after each test so mutations don't leak
    await vscode.workspace
      .getConfiguration('claudeHistory')
      .update('folderNavigation', 'sameTab', vscode.ConfigurationTarget.Global)
  })

  test('Smoke 1: openWorkspace command creates a webview panel', async () => {
    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    const tab = await waitForWebviewTab()
    assert.ok(tab, 'A webview panel tab should be open after claudeHistory.openWorkspace')
  })

  test('Smoke 2: sameTab mode reuses the same panel on second openWorkspace', async () => {
    await vscode.workspace
      .getConfiguration('claudeHistory')
      .update('folderNavigation', 'sameTab', vscode.ConfigurationTarget.Global)

    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    await waitForWebviewTab()
    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    await new Promise(r => setTimeout(r, 500))

    const tabs = getWebviewTabs()
    assert.strictEqual(tabs.length, 1, 'sameTab mode should reuse the panel (only 1 webview tab)')
  })

  test('Smoke 3: refresh command keeps panel open', async () => {
    // Open a panel, then call refresh — panel should survive without crashing
    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    await waitForWebviewTab()

    await vscode.commands.executeCommand('claudeHistory.refresh')
    await new Promise(r => setTimeout(r, 500))

    const tabs = getWebviewTabs()
    assert.ok(tabs.length > 0, 'Panel should remain open after claudeHistory.refresh')
  })

  test('Smoke 4: newTab mode opens a panel without crashing', async () => {
    await vscode.workspace
      .getConfiguration('claudeHistory')
      .update('folderNavigation', 'newTab', vscode.ConfigurationTarget.Global)

    // Two distinct folder paths would be needed to test separate-panel creation,
    // but the test workspace only has one folder. Verify the extension doesn't crash.
    await vscode.commands.executeCommand('claudeHistory.openWorkspace')
    const tab = await waitForWebviewTab()
    assert.ok(tab, 'newTab mode should open a webview panel')
    // Config restored in teardown()
  })
})
