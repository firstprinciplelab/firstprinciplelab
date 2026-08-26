export class FormRequest {
  constructor(input?: unknown, options?: Record<string, unknown>);
  authorize(): boolean | Promise<boolean>;
  rules(): Record<string, unknown>;
  messages(): Record<string, string>;
  attributes(): Record<string, string>;
  prepareForValidation(): void | Promise<void>;
  passedValidation(): void | Promise<void>;
  validateResolved(options?: Record<string, unknown>): Promise<unknown>;
  validated(): Record<string, unknown>;
  safe(): unknown;
}
export class ValidationException extends Error {
  status: number;
  result: unknown;
  errors(): Record<string, unknown>;
  toJSON(): Record<string, unknown>;
}
export function createValidationMiddleware(schema: unknown, options?: Record<string, unknown>): (req: unknown, res: unknown, next: (...args: unknown[]) => unknown) => Promise<unknown>;
export function attachValidationHelpers(req: unknown, manager: unknown, options?: Record<string, unknown>): unknown;
export function sendValidationError(res: unknown, result: unknown, options?: Record<string, unknown>): unknown;
export function websocketValidationMiddleware(schema: unknown, options?: Record<string, unknown>): unknown;
export function tcpValidationMiddleware(schema: unknown, options?: Record<string, unknown>): unknown;
export function udpValidationMiddleware(schema: unknown, options?: Record<string, unknown>): unknown;
export function messageValidationMiddleware(schema: unknown, options?: Record<string, unknown>): unknown;
