import type { JwtAlgorithm, JwtCompatibility, JwtLimits, SignOptions, VerifyOptions } from './index.js';
export interface RawNodeJwtConfig {
  profile: JwtCompatibility;
  environment: string;
  secret?: string;
  signingKey?: unknown;
  verificationKey?: unknown;
  sign: SignOptions & { algorithm?: JwtAlgorithm };
  verify: VerifyOptions;
  limits: JwtLimits;
  startup: Record<string, unknown>;
  keyCache: Record<string, unknown>;
  jwks: Record<string, unknown>;
  tenancy: Record<string, unknown>;
  revocation: Record<string, unknown>;
  middleware: Record<string, unknown>;
  policies: Record<string, unknown>;
  metrics: Record<string, unknown>;
  audit: Record<string, unknown>;
}
declare const config: RawNodeJwtConfig;
export default config;
