export interface ReactiveComponentDomHarness {
  document: Document;
  window: Window;
  createElement(tagName: string, attributes?: Record<string, unknown>): HTMLElement;
  restore(): void;
}

export function createReactiveComponentDomHarness(options?: Record<string, unknown>): ReactiveComponentDomHarness;
