const esbuild = require('esbuild')
const { execSync, spawn } = require('child_process')
const production = process.argv.includes('--production')
const watch = process.argv.includes('--watch')

const tailwindInput = 'src/webview-ui/styles.css'
const tailwindOutput = 'out/webview/styles.css'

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
  jsx: 'automatic',
  outfile: 'out/webview/main.js',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
}

const webviewListOptions = {
  entryPoints: ['src/webview-ui-list/main.tsx'],
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  jsx: 'automatic',
  outfile: 'out/webview-list/main.js',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
}

function buildTailwind() {
  const minifyFlag = production ? '--minify' : ''
  execSync(`npx @tailwindcss/cli -i ${tailwindInput} -o ${tailwindOutput} ${minifyFlag}`, { stdio: 'inherit' })
}

function watchTailwind() {
  const child = spawn('npx', ['@tailwindcss/cli', '-i', tailwindInput, '-o', tailwindOutput, '--watch'], {
    stdio: 'inherit',
    shell: true,
  })
  child.on('error', (err) => console.error('Tailwind watch error:', err))
}

async function build() {
  if (watch) {
    buildTailwind()
    watchTailwind()
    const [extCtx, webCtx, webListCtx] = await Promise.all([
      esbuild.context(extensionOptions),
      esbuild.context(webviewOptions),
      esbuild.context(webviewListOptions),
    ])
    await Promise.all([extCtx.watch(), webCtx.watch(), webListCtx.watch()])
    console.log('Watching...')
  } else {
    await Promise.all([
      esbuild.build(extensionOptions),
      esbuild.build(webviewOptions),
      esbuild.build(webviewListOptions),
    ])
    buildTailwind()
  }
}

build().catch(() => process.exit(1))
