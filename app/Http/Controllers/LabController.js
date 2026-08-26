'use strict';


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

const RawNodeMail = (await import('#mail')).default;
const { Email } = RawNodeMail;

const mg = Email.providers.mailgun;

export default class LabController {
  static properties = ['Mongo', 'storage', 'fs', 'env', 'mail', 'auth'];

  constructor(Mongo, storage, fs, env, mail, auth) {
    this.Mongo = Mongo;
    this.storage = storage;
    this.fs = fs;
    this.env = env;
    this.mail = mail;
    this.auth = auth;
  }

  async index(req, res) {


    console.log('AuhthLoginController auth:', req);


  mg.on('error', (err) => {
  // console.error('[mailgun provider event]', {
  //   message: err.message,
  //   name: err.name,
  //   code: err.code,
  //   endpoint: err.endpoint,
  //   providerMessage: err.providerMessage,
  //   body: err.body,
  // });
});

// console.log('Mail defaults:', Email.stats().defaults);
// console.log('Mailgun diagnostics:', mg.diagnostics?.() || {
//   domain: mg._domain,
//   base: mg._base,
//   region: mg._region,
//   apiKeyLoaded: Boolean(mg._apiKey),
//   endpoint: `${mg._base}/${encodeURIComponent(mg._domain)}/messages`,
// });

const rawKey = process.env.MAILGUN_API_KEY || process.env.MG_KEY || '';
const trimmedKey = rawKey.trim();

// console.log('Mailgun credential shape:', {
//   domain: process.env.MAILGUN_DOMAIN || process.env.MG_DOMAIN || '',
//   region: process.env.MAILGUN_REGION || process.env.MG_REGION || 'us',
//   keyPresent: Boolean(rawKey),
//   keyLength: rawKey.length,
//   trimmedKeyLength: trimmedKey.length,
//   hasOuterQuotes:
//     (rawKey.startsWith('"') && rawKey.endsWith('"')) ||
//     (rawKey.startsWith("'") && rawKey.endsWith("'")),
//   hasWhitespaceMismatch: rawKey !== trimmedKey,
// });

try {
  const result = await this.mail
    .using('mailgun')
    .from('ericson.weah@rawnodejs.com', 'RawNode')
    .to('ericson.weah@gmail.com', { name: 'Ada' })
    .subject('Welcome to RawNode')
    .text('Hi Ada — welcome to RawNode.')
    .send();

  // console.log(result);
} catch (err) {
  // console.error('Mailgun send failed:', {
  //   message: err.message,
  //   name: err.name,
  //   code: err.code,
  //   transient: err.transient,
  //   endpoint: err.endpoint,
  //   domain: err.domain,
  //   region: err.region,
  //   base: err.base,
  //   providerMessage: err.providerMessage,
  //   body: err.body,
  // });

  throw err;
}
    return res.json({
      message: 'LabController index',
      Mongo: {
        ok: !!this.Mongo,
        type: this.Mongo?.constructor?.name || typeof this.Mongo,
      },
      storage: {
        ok: !!this.storage,
        type: this.storage?.constructor?.name || typeof this.storage,
        hasDisk: typeof this.storage?.disk === 'function',
      },
      fs: {
        ok: !!this.fs,
        type: this.fs?.constructor?.name || typeof this.fs,
        hasWrite: typeof this.fs?.write === 'function',
      },
      env: {
        ok: !!this.env,
        type: this.env?.constructor?.name || typeof this.env,
        hasGet: typeof this.env?.get === 'function',
      },
      mail: {
        ok: !!this.mail,
        type: this.mail?.constructor?.name || typeof this.mail,
        hasSend: typeof this.mail?.send === 'function',
      },
    });
  }

 
  
}