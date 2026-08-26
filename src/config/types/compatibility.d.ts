import type { ConfigCompatibilityProfile, ConfigProfileName } from './core.js';
export const COMPATIBILITY_PROFILES: Readonly<Record<'compat' | 'v1' | 'strict' | 'production', ConfigCompatibilityProfile>>;
export function resolveCompatibilityProfile(
  profile?: ConfigProfileName | ConfigCompatibilityProfile,
  overrides?: Partial<ConfigCompatibilityProfile>,
): ConfigCompatibilityProfile;
export default resolveCompatibilityProfile;
