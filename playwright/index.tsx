// playwright/index.tsx
// CT bootstrap: injected into each test page before components mount.

// Mock VS Code API — acquireVsCodeApi() is normally injected by VS Code at runtime.
// We provide a no-op so postMessage calls don't throw.
;(window as any).acquireVsCodeApi = () => ({
  postMessage: () => {},
  getState: () => ({}),
  setState: () => {},
})

// Inject VS Code dark theme CSS variables so components render with correct styles.
const style = document.createElement('style')
style.textContent = `
  :root {
    --vscode-foreground: #cccccc;
    --vscode-editor-background: #1e1e1e;
    --vscode-font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --vscode-font-size: 13px;
    --vscode-descriptionForeground: #8a8a8a;
    --vscode-focusBorder: #007fd4;
    --vscode-button-background: #0e639c;
    --vscode-button-foreground: #ffffff;
    --vscode-button-secondaryBackground: #3a3d41;
    --vscode-button-secondaryForeground: #cccccc;
    --vscode-button-border: transparent;
    --vscode-input-background: #3c3c3c;
    --vscode-badge-background: #4d4d4d;
    --vscode-badge-foreground: #cccccc;
    --vscode-list-hoverBackground: #2a2d2e;
    --vscode-list-activeSelectionBackground: #094771;
    --vscode-panel-border: #333333;
    --vscode-widget-border: #333333;
    --vscode-sideBarSectionHeader-background: #252526;
    --vscode-sideBarSectionHeader-foreground: #bbbbbb;
    --vscode-terminal-ansiBlue: #569cd6;
    --vscode-terminal-ansiGreen: #4ec9b0;
    --vscode-terminal-ansiYellow: #dcdcaa;
    --vscode-terminal-ansiCyan: #4fc1ff;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--vscode-editor-background); color: var(--vscode-foreground); }
`
document.head.appendChild(style)
