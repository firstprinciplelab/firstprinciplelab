export const VALIDATION_PROTOCOL: Readonly<{ NAME: string; VERSION: number; REQUEST: string; RESPONSE: string; CANCEL: string; MANIFEST: string }>;
export const VALIDATION_TRANSPORTS: readonly string[];
export interface ValidationProtocolError extends Error { code: string; status: number; details?: Record<string, unknown> }
export function validateRequestEnvelope(input: unknown, options?: Record<string, unknown>): { ok: true; value: Readonly<Record<string, unknown>> } | { ok: false; error: ValidationProtocolError };
export function createResponseEnvelope(request: Record<string, unknown>, result: unknown, options?: Record<string, unknown>): Readonly<Record<string, unknown>>;

export class RemoteValidationController {
  constructor(options?: Record<string, unknown>);
  validate(input: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  handleHttp(req: unknown, res: unknown, options?: Record<string, unknown>): Promise<unknown>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class ValidationTransportBridge {
  constructor(options: { controller: RemoteValidationController; events?: unknown });
  middleware(transport: string, options?: Record<string, unknown>): (message: unknown, context?: Record<string, unknown>, next?: ((result: unknown, context: unknown) => unknown)) => Promise<unknown>;
  http(options?: Record<string, unknown>): (req: unknown, res: unknown, next?: unknown) => unknown;
  websocket(options?: Record<string, unknown>): ReturnType<ValidationTransportBridge['middleware']>;
  live(options?: Record<string, unknown>): ReturnType<ValidationTransportBridge['middleware']>;
  sdspa(options?: Record<string, unknown>): ReturnType<ValidationTransportBridge['middleware']>;
  tcp(options?: Record<string, unknown>): ReturnType<ValidationTransportBridge['middleware']>;
  udp(options?: Record<string, unknown>): ReturnType<ValidationTransportBridge['middleware']>;
  snapshot(): Record<string, unknown>;
}
export interface ValidatorEnterpriseServices {
  universal: unknown;
  manifest: unknown;
  compatibility: unknown;
  studio: unknown;
  remote: RemoteValidationController;
  transport: ValidationTransportBridge;
  close(): Promise<void>;
  boot?(options?: Record<string, unknown>): Promise<unknown>;
}
export function installValidatorEnterpriseServices(app: unknown, options?: Record<string, unknown>): ValidatorEnterpriseServices;
