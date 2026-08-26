import type { HashConfigValidationResult, HashOptions } from './index.js';
declare const config: HashOptions & { validateOnBoot?: boolean };
export default config;
export function validateHashConfig(input?: HashOptions, options?: { production?: boolean }): HashConfigValidationResult;
export function assertHashConfig(input?: HashOptions, options?: { production?: boolean }): HashConfigValidationResult;
