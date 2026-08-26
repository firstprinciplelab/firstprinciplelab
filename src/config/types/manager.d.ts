export default class ConfigManager {
  constructor(configDir?: string, options?: Record<string, unknown>);
  init(): Promise<this>;
  load(): Promise<unknown>;
  reload(): Promise<unknown>;
  get(namespace: string): unknown;
  use(plugin: unknown, options?: Record<string, unknown>): this;
  usePlugins(...plugins: unknown[]): this;
  close(): Promise<void> | void;
}
