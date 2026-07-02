import type { WebviewMessage } from './types';

interface VSCodeApi {
  postMessage(message: WebviewMessage): void;
}

declare function acquireVsCodeApi(): VSCodeApi;

let api: VSCodeApi | null = null;

export function getVSCodeAPI(): VSCodeApi {
  if (!api) {
    api = acquireVsCodeApi();
  }
  return api;
}

export function postMessage(message: WebviewMessage): void {
  getVSCodeAPI().postMessage(message);
}
