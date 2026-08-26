'use strict';

import path from 'node:path';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { IdentityStudioServer } from '../studio/IdentityStudioServer.js';

class AuthCommand {
  constructor(app) { this.app = app; }
  resolve(key, fallback = null) { try { return this.app?.resolve?.(key) ?? this.app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; } }
  auth() { const value = this.resolve('auth'); if (!value) throw new Error('RawNode Auth is unavailable.'); return value; }
  output(value) { const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2); process.stdout.write(`${text}\n`); return value; }
  options(value = {}) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  async user(id, provider = null) { if (id == null || id === '') throw new TypeError('A user identifier is required.'); return await this.auth().getProvider(provider).retrieveById(id); }
}

export class AuthConfigLintCommand extends AuthCommand {
  signature = 'auth:config:lint';
  description = 'Validate RawNode Identity configuration, capabilities, and deployment guarantees.';
  async handle(options = {}) { const result = await this.auth().identity().diagnose(this.options(options)); this.output(result); return result.ok ? 0 : 1; }
}
export class AuthConfigShowCommand extends AuthCommand {
  signature = 'auth:config:show {path?}';
  description = 'Show the redacted effective RawNode Identity configuration.';
  async handle(pathOrOptions = null) { const options = this.options(pathOrOptions); const target = typeof pathOrOptions === 'string' ? pathOrOptions : options.path; const result = target ? this.auth().configuration.explain(target) : this.auth().configuration.redacted(); this.output(result); return 0; }
}
export class AuthKeysListCommand extends AuthCommand {
  signature = 'auth:keys:list {purpose?}';
  description = 'List purpose-separated authentication key metadata without exposing key material.';
  async handle(purposeOrOptions = null) { const options = this.options(purposeOrOptions); const purpose = typeof purposeOrOptions === 'string' ? purposeOrOptions : options.purpose; this.output({ keys: this.auth().keys().list(purpose), validation: this.auth().keys().validate({ production: options.production === true }) }); return 0; }
}
export class AuthKeysRotateCommand extends AuthCommand {
  signature = 'auth:keys:rotate {purpose}';
  description = 'Rotate a purpose-separated authentication key while retaining verification-only predecessors.';
  async handle(purpose, options = {}) { const source = this.options(options); const result = await this.auth().keys().rotate(purpose || source.purpose, { ...source, material: source.material || source.secret }); this.output(result); return 0; }
}
export class AuthSessionsListCommand extends AuthCommand {
  signature = 'auth:sessions:list {user}';
  description = 'List active identity sessions for a user.';
  async handle(userId, options = {}) { const source = this.options(options); const user = await this.user(userId || source.user, source.provider); const sessions = user ? await this.auth().sessions().listForUser(user, source) : []; this.output({ userId: userId || source.user, sessions }); return user ? 0 : 1; }
}
export class AuthSessionsRevokeCommand extends AuthCommand {
  signature = 'auth:sessions:revoke {session?}';
  description = 'Revoke one session or all sessions for a user.';
  async handle(sessionId, options = {}) { const source = this.options(options); let result; if (source.user) result = await this.auth().sessions().revokeForUser(source.user, { ...source, reason: source.reason || 'console' }); else result = await this.auth().sessions().revoke(sessionId || source.session, { ...source, reason: source.reason || 'console' }); this.output({ ok: !!result, result }); return result ? 0 : 1; }
}
export class AuthTokensListCommand extends AuthCommand {
  signature = 'auth:tokens:list {user}';
  description = 'List personal access and refresh token metadata for a user.';
  async handle(userId, options = {}) { const source = this.options(options); const tokens = await this.auth().tokens().listForUser(userId || source.user, source); this.output({ userId: userId || source.user, tokens }); return 0; }
}
export class AuthTokensRevokeCommand extends AuthCommand {
  signature = 'auth:tokens:revoke {token?}';
  description = 'Revoke a token, token family, or every token belonging to a user.';
  async handle(tokenId, options = {}) { const source = this.options(options); let result; if (source.family) result = await this.auth().tokens().revokeFamily(source.family, source.reason || 'console'); else if (source.user) result = await this.auth().tokens().revokeForUser(source.user, source.reason || 'console'); else result = await this.auth().tokens().revoke(tokenId || source.token, source.reason || 'console'); this.output({ ok: !!result, result }); return result ? 0 : 1; }
}
export class AuthMfaStatusCommand extends AuthCommand {
  signature = 'auth:mfa:status {user}';
  description = 'Inspect MFA enrollment and factor status for a user.';
  async handle(userId, options = {}) { const source = this.options(options); const user = await this.user(userId || source.user, source.provider); const result = user ? await this.auth().mfa().status(user) : null; this.output({ userId: userId || source.user, result }); return user ? 0 : 1; }
}
export class AuthMfaResetCommand extends AuthCommand {
  signature = 'auth:mfa:reset {user}';
  description = 'Revoke MFA enrollment and trusted devices for a user.';
  async handle(userId, options = {}) { const source = this.options(options); const user = await this.user(userId || source.user, source.provider); const result = user ? await this.auth().mfa().disable(user, { ...source, reason: source.reason || 'console' }) : false; this.output({ ok: !!result, userId: userId || source.user }); return result ? 0 : 1; }
}
export class AuthPolicyListCommand extends AuthCommand {
  signature = 'auth:policy:list';
  description = 'List registered Gate abilities, policies, and Access delegation status.';
  async handle() { const gate = this.auth().gate(); const result = { abilities: [...gate.abilities.keys()].sort(), policies: [...gate.policies.keys()].sort(), beforeHooks: gate.beforeCallbacks.length, afterHooks: gate.afterCallbacks.length, accessDelegated: !!gate.access }; this.output(result); return 0; }
}
export class AuthPolicyExplainCommand extends AuthCommand {
  signature = 'auth:policy:explain {ability} {user?}';
  description = 'Evaluate and explain an authorization decision.';
  async handle(ability, userIdOrOptions = null, maybeOptions = {}) { const options = typeof userIdOrOptions === 'object' ? userIdOrOptions : this.options(maybeOptions); const userId = typeof userIdOrOptions === 'string' ? userIdOrOptions : options.user; const user = userId ? await this.user(userId, options.provider) : null; const result = await this.auth().gate().inspect(ability || options.ability, user, ...(options.arguments || [])); this.output(result.toJSON?.() || result); return result.allowed ? 0 : 1; }
}
export class AuthAuditVerifyCommand extends AuthCommand {
  signature = 'auth:audit:verify';
  description = 'Verify authentication audit health and the Security audit chain when available.';
  async handle(options = {}) { const audit = this.auth().audit(); const result = typeof audit.verify === 'function' ? await audit.verify(this.options(options)) : { ok: audit.health?.()?.ok !== false, health: audit.health?.(), message: 'Chain verification is delegated to RawNode Security when configured.' }; this.output(result); return result.ok ? 0 : 1; }
}
export class AuthBenchmarkCommand extends AuthCommand {
  signature = 'auth:benchmark';
  description = 'Run the zero-dependency RawNode Identity microbenchmark.';
  async handle(options = {}) { const result = await runIdentityBenchmark(this.auth(), this.options(options)); this.output(result); return result.failed === 0 ? 0 : 1; }
}
export class AuthStudioCommand extends AuthCommand {
  signature = 'auth:studio';
  description = 'Start the explicit loopback-only RawNode Identity Studio server.';
  async handle(options = {}) {
    const source = this.options(options);
    const manager = this.resolve('auth.studio');
    if (!manager) throw new Error('auth.studio is not registered.');
    const server = new IdentityStudioServer({ manager, host: source.host || '127.0.0.1', port: Number(source.port || 0), token: source.token });
    const address = await server.start({ allowRemote: source.allowRemote === true, signal: source.signal, assertTransportStartAllowed: source.assertTransportStartAllowed });
    this.app?.instance?.('auth.studio.server', server);
    this.output(address);
    return 0;
  }
}

class MakeAuthArtifactCommand extends AuthCommand {
  kind = 'artifact'; directory = 'app/Auth'; suffix = '';
  async handle(name, options = {}) {
    const source = this.options(options);
    const className = safeClassName(name || source.name, this.suffix);
    const root = path.resolve(this.app?.rootPath || this.app?.basePath || process.cwd());
    const directory = path.resolve(root, source.path || this.directory);
    if (!inside(root, directory)) throw new Error('Auth artifact path resolves outside the application root.');
    const file = path.join(directory, `${className}.js`);
    await mkdir(directory, { recursive: true });
    if (!source.force && await exists(file)) throw Object.assign(new Error(`File already exists: ${file}`), { code: 'AUTH_SCAFFOLD_EXISTS' });
    await writeFile(file, this.template(className), 'utf8');
    this.output({ ok: true, kind: this.kind, file: path.relative(root, file).replaceAll('\\', '/') });
    return 0;
  }
}
export class MakeAuthGuardCommand extends MakeAuthArtifactCommand { signature='make:auth-guard {name}'; description='Scaffold a RawNode authentication guard.'; kind='guard'; directory='app/Auth/Guards'; suffix='Guard'; template(name){return `'use strict';\n\nimport { Guard } from '#auth';\n\nexport class ${name} extends Guard {\n  constructor(provider, context = {}, options = {}) { super(); this.provider = provider; this.context = context; this.options = options; }\n  async user() { return null; }\n}\n\nexport default ${name};\n`;}}
export class MakeAuthProviderCommand extends MakeAuthArtifactCommand { signature='make:auth-provider {name}'; description='Scaffold a RawNode user provider.'; kind='provider'; directory='app/Auth/Providers'; suffix='UserProvider'; template(name){return `'use strict';\n\nimport { UserProvider } from '#auth';\n\nexport class ${name} extends UserProvider {\n  async retrieveById(identifier, context = {}) { return null; }\n  async retrieveByCredentials(credentials, context = {}) { return null; }\n  async validateCredentials(user, credentials, context = {}) { return false; }\n}\n\nexport default ${name};\n`;}}
export class MakeAuthPolicyCommand extends MakeAuthArtifactCommand { signature='make:auth-policy {name}'; description='Scaffold a RawNode authorization policy.'; kind='policy'; directory='app/Policies'; suffix='Policy'; template(name){return `'use strict';\n\nexport class ${name} {\n  async view(user, resource, context = {}) { return false; }\n  async create(user, context = {}) { return false; }\n  async update(user, resource, context = {}) { return false; }\n  async delete(user, resource, context = {}) { return false; }\n}\n\nexport default ${name};\n`;}}
export class MakeAuthFactorCommand extends MakeAuthArtifactCommand { signature='make:auth-factor {name}'; description='Scaffold a RawNode assurance factor.'; kind='factor'; directory='app/Auth/Factors'; suffix='Factor'; template(name){return `'use strict';\n\nexport class ${name} {\n  static type = '${name.replace(/Factor$/, '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}';\n  async enroll(user, context = {}) { throw new Error('Not implemented.'); }\n  async verify(user, credential, context = {}) { return { ok: false, reason: 'not_implemented' }; }\n}\n\nexport default ${name};\n`;}}

export const IDENTITY_COMMANDS = Object.freeze([
  AuthConfigLintCommand, AuthConfigShowCommand, AuthKeysListCommand, AuthKeysRotateCommand,
  AuthSessionsListCommand, AuthSessionsRevokeCommand, AuthTokensListCommand, AuthTokensRevokeCommand,
  AuthMfaStatusCommand, AuthMfaResetCommand, AuthPolicyListCommand, AuthPolicyExplainCommand,
  AuthAuditVerifyCommand, AuthBenchmarkCommand, AuthStudioCommand,
  MakeAuthGuardCommand, MakeAuthProviderCommand, MakeAuthPolicyCommand, MakeAuthFactorCommand,
]);

export async function runIdentityBenchmark(auth, options = {}) {
  const iterations = Math.max(100, Number(options.iterations || 10_000));
  const context = { req: { id: 'benchmark', headers: {}, url: '/', method: 'GET' }, session: memorySession() };
  const loop = monitorEventLoopDelay({ resolution: 10 }); loop.enable();
  let failed = 0;
  const started = performance.now();
  for (let index = 0; index < iterations; index++) {
    try { const value = auth.context(context, { force: true }); await value.snapshot({ includeUser: false }); await value.close?.(); }
    catch { failed++; }
  }
  const elapsedMs = performance.now() - started; loop.disable();
  return Object.freeze({ scenario: 'context-create-snapshot-close', iterations, failed, elapsedMs, operationsPerSecond: iterations / (elapsedMs / 1_000), averageMicroseconds: (elapsedMs * 1_000) / iterations, eventLoopDelayMs: { mean: Number.isFinite(loop.mean) ? loop.mean / 1e6 : 0, p99: Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0 }, node: process.versions.node });
}

function memorySession(){const values=new Map();return{async get(k,d){return values.has(k)?values.get(k):d;},async set(k,v){values.set(k,v);return v;},async remove(k){return values.delete(k);},async regenerate(){return this;},id:'benchmark-session'};}
function safeClassName(value, suffix=''){const raw=String(value||'').trim().replace(/\.js$/i,'').split(/[\\/._:-]+/).filter(Boolean).map((part)=>part.charAt(0).toUpperCase()+part.slice(1).replace(/[^a-zA-Z0-9_$]/g,'')).join('');if(!raw||!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(raw))throw new TypeError('A valid artifact name is required.');return suffix&&raw.endsWith(suffix)?raw:`${raw}${suffix}`;}
function inside(root,candidate){const relative=path.relative(root,candidate);return relative===''||(!relative.startsWith('..')&&!path.isAbsolute(relative));}
async function exists(file){try{await access(file);return true;}catch{return false;}}
