export * from './universal.js';

import type {
  UniversalViewManager,
  UniversalViewRenderOptions,
  UniversalViewRenderResult,
  UniversalViewRequest,
} from './universal.js';

export interface RawViewRenderOptions extends Record<string, unknown> {
  hydrate?: boolean;
  signal?: AbortSignal;
}

export class RawView {
  constructor(options?: Record<string, unknown>);
  readonly root: string;
  readonly hydrate: boolean;
  readonly universalView: UniversalViewManager;
  render(viewName: string, data?: Record<string, unknown>, options?: RawViewRenderOptions | null): Promise<string>;
  renderDocs(viewName: string, data?: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  docs(viewName: string, data?: Record<string, unknown>, options?: Record<string, unknown>): Promise<string>;
  clientModule(viewName: string, options?: Record<string, unknown>): Promise<unknown>;
  iterate(viewName: string, data?: Record<string, unknown>, options?: Record<string, unknown>): AsyncIterable<string>;
  stream(viewName: string, data?: Record<string, unknown>, writer?: unknown, options?: Record<string, unknown>): Promise<unknown>;
  universal(viewName?: string | null): UniversalViewManager | UniversalViewRequest;
  renderUniversal<TState = Record<string, unknown>>(viewName: string, data?: Record<string, unknown>, options?: UniversalViewRenderOptions): Promise<UniversalViewRenderResult<TState>>;
  describeUniversal(viewName: string, options?: UniversalViewRenderOptions): Promise<unknown>;
  loadUniversalManifest(file?: string | null, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export { RawView as View };
export default RawView;
