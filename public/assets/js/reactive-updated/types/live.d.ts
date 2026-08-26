import type {
  ReactiveActionOptions,
  ReactiveComponent,
  Signal,
} from './components.d.ts';

export interface LiveClientBridgeOptions {
  engine?: unknown;
  serverComponent?: string;
  serverActions?: string[];
  selector?: string;
  timeoutMs?: number;
  requireSignedSnapshot?: boolean;
  waitForPatch?: boolean;
  development?: boolean;
  maxListeners?: number;
}

export class LiveClientBridge {
  readonly component: ReactiveComponent;
  readonly serverRoot: Element | null;
  readonly connection: Signal<string>;
  readonly pending: Signal<boolean>;
  readonly error: Signal<Error | null>;
  readonly acknowledged: Signal<boolean>;
  constructor(component: ReactiveComponent, options?: LiveClientBridgeOptions);
  attach(root?: Element | null): this;
  resolveEngine(): unknown;
  serverAction(action: string, params?: unknown[] | unknown, options?: ReactiveActionOptions & Record<string, unknown>): Promise<unknown>;
  reconcile(serverRoot: Element | null, response?: unknown): unknown;
  close(reason?: string): void;
}

export class LiveClientComponent<
  State extends Record<string, unknown> = Record<string, unknown>,
  Props extends Record<string, unknown> = Record<string, unknown>,
> extends ReactiveComponent<State, Props> {
  static serverComponent: string | null;
  static serverActions: string[];
  readonly live: LiveClientBridge;
  serverAction(action: string, params?: unknown[] | unknown, options?: ReactiveActionOptions & Record<string, unknown>): Promise<unknown>;
  reconcileServer(response?: unknown, serverRoot?: Element | null): unknown;
}

export function getLiveClientBridgeHub(): {
  bridges: Set<LiveClientBridge>;
  listeners: unknown[];
  installed: boolean;
};
