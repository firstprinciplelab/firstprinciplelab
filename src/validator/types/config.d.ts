export interface ValidatorConfigurationShape {
  profile: 'legacy' | 'strict' | 'enterprise' | 'production' | string;
  bail?: boolean | 'field' | 'global';
  unknownKeys?: 'preserve' | 'strip' | 'error';
  coercion?: boolean;
  strictSchema?: boolean;
  compilerCacheMax?: number;
  compilerCacheMaxBytes?: number;
  limits: Record<string, number>;
  security: Record<string, unknown>;
  sanitize: Record<string, unknown>;
  observability: Record<string, unknown>;
  worker: Record<string, unknown>;
  universal: Record<string, unknown>;
  manifest: Record<string, unknown>;
  compatibility: Record<string, unknown>;
  remote: Record<string, unknown>;
  studio: Record<string, unknown>;
  email: Record<string, unknown>;
  [key: string]: unknown;
}
declare const configuration: ValidatorConfigurationShape;
export default configuration;
