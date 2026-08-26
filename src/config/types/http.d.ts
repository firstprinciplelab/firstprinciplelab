export default class HttpService {
  constructor(options?: Record<string, unknown>);
  get(url: string | URL, options?: object): Promise<unknown>;
  close(): Promise<void> | void;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
}
export { HttpService };
export class InMemoryCache { constructor(options?: object); }
export function fetchSSE(url: string | URL, options?: object): AsyncIterable<unknown>;
export function createWebhookServer(options?: object): unknown;
