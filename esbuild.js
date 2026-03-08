const esbuild = require('esbuild')
const production = process.argv.includes('--production')
const watch = process.argv.includes('--watch')

const extensionOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  platform: 'node',
  target: 'node18',
  external: ['vscode'],
  outfile: 'out/extension.js',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
}

const webviewOptions = {
  entryPoints: ['src/webview-ui/main.tsx'],
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  outfile: 'out/webview/main.js',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
}

async function build() {
  if (watch) {
    const [extCtx, webCtx] = await Promise.all([
      esbuild.context(extensionOptions),
      esbuild.context(webviewOptions),
    ])
    await Promise.all([extCtx.watch(), webCtx.watch()])
    console.log('Watching...')
  } else {
    await Promise.all([
      esbuild.build(extensionOptions),
      esbuild.build(webviewOptions),
    ])
  }
}

build().catch(() => process.exit(1))
