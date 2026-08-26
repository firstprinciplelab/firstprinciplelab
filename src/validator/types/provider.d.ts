export class ValidatorServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
}
export class ValidatorDoctorCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<unknown> }
export class ValidatorRulesCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<unknown> }
export class ValidatorExplainCommand { constructor(app: unknown); signature: string; description: string; handle(schema: unknown): Promise<unknown> }
export class ValidatorBenchCommand { constructor(app: unknown); signature: string; description: string; handle(options?: Record<string, unknown>): Promise<unknown> }
export default ValidatorServiceProvider;
