'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditEnvText, canonicalizeEnvText, sanitizeEnvText, schemaFromEnvAudit, parseEnvText } from '../../index.js';

test('env audit detects duplicates, unresolved references and weak secrets without exposing values', () => {
  const text = 'APP_ENV=production\nAPP_DEBUG=true\nSESSION_SECRET=change_me\nA=${MISSING}\nA=last\n';
  const audit = auditEnvText(text, { production: true, assumeShared: true });
  assert.equal(audit.duplicates[0].key, 'A');
  assert.ok(audit.diagnostics.some((item) => item.code === 'ENV_WEAK_SECRET'));
  assert.ok(audit.diagnostics.some((item) => item.code === 'ENV_PRODUCTION_DEBUG_ENABLED'));
  assert.equal(JSON.stringify(audit).includes('change_me'), false);
  const parsed = parseEnvText(text);
  assert.equal(Object.keys(parsed.entries[0] || {}).includes('_value'), false);
});

test('env sanitizer and generated schema preserve structure while replacing secrets', () => {
  const text = '# App\nAPP_NAME=RawNode\nAPP_KEY=literal-secret\nPORT=3000\n';
  const audit = auditEnvText(text);
  const sanitized = sanitizeEnvText(text);
  assert.match(sanitized, /APP_NAME=RawNode/);
  assert.match(sanitized, /APP_KEY=<inject-securely>/);
  assert.equal(sanitized.includes('literal-secret'), false);
  const schema = schemaFromEnvAudit(audit, { production: true });
  assert.equal(schema.properties.PORT.type, 'integer');
  assert.equal(schema.properties.APP_KEY.sensitive, true);
});


test('secret classification distinguishes credentials from metadata controls', () => {
  const text = [
    'AUTH_PASSWORD_FIELD=password_hash',
    'AUTH_PASSWORD_MIN_LENGTH=12',
    'AUTH_TOKEN_PREFIX=rn_pat_',
    'AUTH_TOKEN_TTL=30d',
    'PAYMENT_ENCRYPTION_KEY_ID=primary',
    'TCP_TLS_REQUEST_CERT=false',
    'JWT_SECRET=literal-secret',
    'AUTH_PASSWORD_PEPPER=pepper-value',
  ].join('\n');
  const audit = auditEnvText(text);
  const byKey = new Map(audit.keys.map((entry) => [entry.key, entry]));
  for (const key of ['AUTH_PASSWORD_FIELD', 'AUTH_PASSWORD_MIN_LENGTH', 'AUTH_TOKEN_PREFIX', 'AUTH_TOKEN_TTL', 'PAYMENT_ENCRYPTION_KEY_ID', 'TCP_TLS_REQUEST_CERT']) {
    assert.equal(byKey.get(key).sensitive, false, key);
  }
  assert.equal(byKey.get('JWT_SECRET').sensitive, true);
  assert.equal(byKey.get('AUTH_PASSWORD_PEPPER').sensitive, true);
});


test('env sanitizer preserves safe secret references and removes earlier duplicates on request', () => {
  const text = 'APP_KEY=literal\nRAWNODE_APP_KEY=${APP_KEY}\nEMPTY_SECRET=\nA=one\nA=two\n';
  const sanitized = sanitizeEnvText(text, { dedupe: true });
  assert.match(sanitized, /APP_KEY=<inject-securely>/);
  assert.match(sanitized, /RAWNODE_APP_KEY=\$\{APP_KEY\}/);
  assert.match(sanitized, /EMPTY_SECRET=/);
  assert.match(sanitized, /duplicate A removed/);
  assert.match(sanitized, /A=two/);
  assert.equal(sanitized.includes('literal'), false);
});


test('production policy is inferred from APP_ENV and extended signing-key names are sanitized', () => {
  const text = [
    'APP_ENV=production',
    'APP_DEBUG=false',
    'RAWNODE_CONFIG_PATCH_HMAC_KEY=high-value-signing-material',
    'MAIL_SMTP_PASSPHRASE=mail-passphrase',
  ].join('\n');
  const audit = auditEnvText(text);
  assert.equal(audit.production, true);
  assert.ok(audit.diagnostics.some((item) => item.code === 'ENV_SECRET_LITERAL' && item.key === 'RAWNODE_CONFIG_PATCH_HMAC_KEY'));
  const sanitized = sanitizeEnvText(text);
  assert.equal(sanitized.includes('high-value-signing-material'), false);
  assert.equal(sanitized.includes('mail-passphrase'), false);
});

test('canonical environment templates can drop duplicate definitions and append policy controls', () => {
  const text = 'A=first\nA=last\nAPP_KEY=literal-value\n';
  const canonical = canonicalizeEnvText(text, {
    duplicateMode: 'drop',
    append: 'RAWNODE_CONFIG_PROFILE=production',
  });
  assert.equal(canonical.includes('A=first'), false);
  assert.match(canonical, /A=last/);
  assert.equal(canonical.includes('literal-value'), false);
  assert.match(canonical, /RAWNODE_CONFIG_PROFILE=production/);
});


test('env sanitizer removes sensitive values from commented assignments and prose', () => {
  const secret = 'very-long-private-material';
  const text = [
    `MAIL_REALTIME_SECRET=${secret}`,
    `# MAIL_REALTIME_SECRET=${secret}`,
    `# copied value: ${secret}`,
  ].join('\n');
  const sanitized = sanitizeEnvText(text);
  assert.equal(sanitized.includes(secret), false);
  assert.match(sanitized, /# MAIL_REALTIME_SECRET=<inject-securely>/);
  assert.match(sanitized, /# copied value: <inject-securely>/);
});
