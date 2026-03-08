import type { ListWebviewMessage } from '../webview/listProtocol'

declare function acquireVsCodeApi(): {
  postMessage(message: ListWebviewMessage): void
  getState(): unknown
  setState(state: unknown): void
}

const api = acquireVsCodeApi()
export const postMessage = (message: ListWebviewMessage): void => api.postMessage(message)
