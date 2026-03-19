import type { WebviewMessage } from '../webview/unifiedProtocol'

interface VsCodeApi {
  postMessage(message: WebviewMessage): void
  getState(): unknown
  setState(state: unknown): void
}

// acquireVsCodeApi() is injected by VS Code into the webview iframe at runtime
declare function acquireVsCodeApi(): VsCodeApi

let _api: VsCodeApi | undefined

function getVsCodeApi(): VsCodeApi {
  if (!_api) {
    _api = acquireVsCodeApi()
  }
  return _api
}

export function postMessage(message: WebviewMessage): void {
  getVsCodeApi().postMessage(message)
}
