export type SecurityApprovalMode = 'none' | 'single' | 'two-person';
export interface SecurityOperationPlan {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly nonce: string;
  readonly operation: string;
  readonly destructive: boolean;
  readonly approval: SecurityApprovalMode;
  readonly input: Readonly<Record<string, unknown>>;
  readonly actor: Readonly<{ id: string; type: string }>;
  readonly reason: string | null;
  readonly baseFingerprint: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly digest: string;
  readonly signature?: string;
}
export declare class SecurityOperationDefinition {
  static id: string | null;
  static mode: 'read' | 'plan' | 'apply';
  static destructive: boolean;
  static approval: SecurityApprovalMode;
  static describe(): Readonly<Record<string, unknown>>;
  static apply(input: Record<string, unknown>, context?: Record<string, unknown>): Promise<unknown>;
}
export declare class SecurityBaselineDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class SecurityControlDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class SecurityPlaybookDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class SecurityExceptionDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class SecurityIntegrationDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class SecurityStoryDefinition { static describe(): Readonly<Record<string, unknown>>; }
export declare class SecurityOperationsStudio {
  constructor(options?: Record<string, unknown>);
  snapshot(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  operationPlan(id: string, input?: Record<string, unknown>, options?: Record<string, unknown>): Promise<SecurityOperationPlan>;
  operationApply(id: string, plan: SecurityOperationPlan, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}
export declare function installSecurityOperationsStudio(app: unknown, options?: Record<string, unknown>): SecurityOperationsStudio;
export declare function createSecurityOperationsStudio(options?: Record<string, unknown>): SecurityOperationsStudio;
export declare function createSecurityStudioCommands(manager: SecurityOperationsStudio): unknown[];
