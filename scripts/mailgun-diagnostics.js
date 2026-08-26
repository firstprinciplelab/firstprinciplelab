import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const RawNodeMail = (await import('#mail')).default;
const { Email } = RawNodeMail;

const mg = Email.providers.mailgun;

mg.on('error', (err) => {
  console.error('[mailgun provider event]', {
    message: err.message,
    name: err.name,
    code: err.code,
    endpoint: err.endpoint,
    providerMessage: err.providerMessage,
    body: err.body,
  });
});

console.log('Mail defaults:', Email.stats().defaults);
console.log('Mailgun diagnostics:', mg.diagnostics?.() || {
  domain: mg._domain,
  base: mg._base,
  region: mg._region,
  apiKeyLoaded: Boolean(mg._apiKey),
  endpoint: `${mg._base}/${encodeURIComponent(mg._domain)}/messages`,
});

const rawKey = process.env.MAILGUN_API_KEY || process.env.MG_KEY || '';
const trimmedKey = rawKey.trim();

console.log('Mailgun credential shape:', {
  domain: process.env.MAILGUN_DOMAIN || process.env.MG_DOMAIN || '',
  region: process.env.MAILGUN_REGION || process.env.MG_REGION || 'us',
  keyPresent: Boolean(rawKey),
  keyLength: rawKey.length,
  trimmedKeyLength: trimmedKey.length,
  hasOuterQuotes:
    (rawKey.startsWith('"') && rawKey.endsWith('"')) ||
    (rawKey.startsWith("'") && rawKey.endsWith("'")),
  hasWhitespaceMismatch: rawKey !== trimmedKey,
});

const to = process.argv[2] || process.env.MAIL_TEST_TO;

if (!to) {
  console.error('Usage: node scripts/mailgun-diagnostics.js you@example.com');
  process.exit(1);
}

try {
  const result = await Email
    .using('mailgun')
    .from(process.env.MAIL_FROM_ADDRESS || 'no-reply@localhost', process.env.MAIL_FROM_NAME || 'RawNode')
    .to(to, { name: 'RawNode Tester' })
    .subject('RawNode Mailgun diagnostics')
    .text('Mailgun is working through RawNode Mail.')
    .send();

  console.log(result);
} catch (err) {
  console.error('Mailgun send failed:', {
    message: err.message,
    name: err.name,
    code: err.code,
    transient: err.transient,
    endpoint: err.endpoint,
    domain: err.domain,
    region: err.region,
    base: err.base,
    providerMessage: err.providerMessage,
    body: err.body,
  });

  throw err;
}