export interface EnvAuditReport { schemaVersion?: number; lineCount?: number; assignments?: number; assignmentCount?: number; uniqueKeys?: number; uniqueKeyCount?: number; duplicates: Array<Record<string, unknown>>; malformed?: Array<Record<string, unknown>>; sensitiveKeyCount?: number; weakSecrets?: string[]; emptySecrets?: string[]; unresolvedReferences?: Array<Record<string, unknown>>; diagnostics: Array<Record<string, unknown>>; keys?: Array<Record<string, unknown>>; ok?: boolean }
export function parseEnvText(text: string, options?: Record<string, unknown>): Record<string, unknown>;
export function auditEnvText(text: string, options?: Record<string, unknown>): EnvAuditReport;
export function auditEnvFile(file: string, options?: Record<string, unknown>): Promise<EnvAuditReport>;
export function sanitizeEnvText(text: string, options?: { secretPlaceholder?: string; valuePlaceholder?: string; redactAllLiterals?: boolean; preserveSecretReferences?: boolean; preserveEmptySecrets?: boolean; dedupe?: boolean }): string;
export function canonicalizeEnvText(text: string, options?: { secretPlaceholder?: string; valuePlaceholder?: string; redactAllLiterals?: boolean; preserveSecretReferences?: boolean; preserveEmptySecrets?: boolean; dedupe?: boolean; duplicateMode?: 'comment' | 'drop'; append?: string }): string;
export function schemaFromEnvAudit(audit: EnvAuditReport, options?: Record<string, unknown>): Record<string, unknown>;
export function loadEnvironmentFiles(files: string[], options?: Record<string, unknown>): Promise<Record<string, unknown>>;
export function classifyEnvKey(key: string): 'secret' | 'plain';
export function maskEnvMap(map: Record<string, unknown>): Record<string, unknown>;
