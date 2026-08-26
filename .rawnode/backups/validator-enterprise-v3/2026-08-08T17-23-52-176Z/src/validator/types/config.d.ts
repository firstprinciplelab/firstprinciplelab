import type { ValidatorOptions, EmailDomainOptions } from './index.js';
export interface RawNodeValidatorConfig extends ValidatorOptions {
  email?: EmailDomainOptions;
}
declare const config: RawNodeValidatorConfig;
export default config;
