export default class PubSubService {
  constructor(options?: Record<string, unknown>);
  publish(topic: string, payload: unknown, options?: object): Promise<unknown>;
  subscribe(topic: string, listener: Function, options?: object): unknown;
  close(): Promise<void> | void;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
}
export { PubSubService };
