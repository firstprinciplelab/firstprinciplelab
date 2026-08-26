export type ProtocolDirection = 'client-to-server' | 'server-to-client' | 'lifecycle';
export interface ClientProtocolManifestRoute {
  name: string;
  protocol: 'tcp' | 'udp' | 'http' | string;
  direction: ProtocolDirection;
  kind: string;
  event?: string | null;
  path?: string | null;
  method?: string | null;
  timeoutMs?: number;
  maxPayloadBytes?: number;
  maxResponseBytes?: number;
  ack?: { mode: string; timeoutMs?: number };
  reliability?: string | null;
  response?: string | null;
  correlation?: string | null;
  replay?: string | null;
}
export interface ClientProtocolManifestData {
  schemaVersion: 1;
  protocol: string;
  protocolVersion?: string | null;
  fingerprint?: string | null;
  features?: readonly string[];
  routes: readonly ClientProtocolManifestRoute[];
}
export interface ClientRouteOperator<T = unknown> {
  request(payload?: unknown, options?: object): Promise<T>;
  send(payload?: unknown, options?: object): Promise<T>;
  notify(payload?: unknown, options?: object): Promise<T>;
  timeout(milliseconds: number): ClientRouteOperator<T>;
  signal(signal: AbortSignal): ClientRouteOperator<T>;
  idempotencyKey(key: string): ClientRouteOperator<T>;
}
export interface RoutedProtocolClient {
  useRoutes(definition: unknown, options?: object): this;
  unuseRoutes(): this;
  route<T = unknown>(name: string, params?: Record<string, unknown>): ClientRouteOperator<T>;
  hasRoute(name: string): boolean;
  routeList(options?: object): readonly ClientProtocolManifestRoute[];
  routeHealth(): object | null;
  routeSnapshot(): object | null;
}
export function withTcpRoutes<T extends object>(client: T, defaults?: object): T & RoutedProtocolClient;
export function withUdpRoutes<T extends object>(client: T, defaults?: object): T & RoutedProtocolClient;
export function defineClientTcpRoutes(builder: (router: unknown) => unknown, options?: object): object;
export function defineClientUdpRoutes(builder: (router: unknown) => unknown, options?: object): object;
