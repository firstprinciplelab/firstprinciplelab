import type { BinaryLike, HashManager, HashOptions, PasswordOperationOptions, PasswordVerificationResult } from './index.js';

export class AuthHasherAdapter {
  constructor(manager: HashManager, options?: PasswordOperationOptions);
  make(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  hash(password: BinaryLike, options?: PasswordOperationOptions): Promise<string>;
  check(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<boolean>;
  verify(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<boolean>;
  verifyDetailed(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  needsRehash(storedHash: string, options?: PasswordOperationOptions): boolean;
  verifyAndUpgrade(password: BinaryLike, storedHash: string, options?: PasswordOperationOptions): Promise<PasswordVerificationResult>;
  secureCompare(left: BinaryLike, right: BinaryLike): boolean;
}

export class HashServiceProvider {
  static dependencies: string[];
  static priority: number;
  constructor(app: any);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
  tearDown(): Promise<void>;
  shutdown(): Promise<void>;
  terminate(): Promise<void>;
}

export class HashDoctorCommand {
  signature: string;
  description: string;
  constructor(appOrManager?: any);
  handle(args?: string[], options?: Record<string, unknown>): Promise<number>;
}


export class HashCapabilitiesCommand extends HashDoctorCommand {}
export class HashSelfTestCommand extends HashDoctorCommand {}
export class HashPolicyCommand extends HashDoctorCommand {}
export class HashInspectCommand extends HashDoctorCommand {}
export class HashCalibrateCommand extends HashDoctorCommand {}
export class HashBenchmarkCommand extends HashDoctorCommand {}
export class HashMigrationPlanCommand extends HashDoctorCommand {}
