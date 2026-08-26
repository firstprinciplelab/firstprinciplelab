import { createHmac } from 'node:crypto';

export class Jwt {
  static secret = process.env.APP_KEY || 'raw_secret_key_change_me';

  static sign(payload) {
    const header = this.base64UrlEncode({ alg: 'HS256', typ: 'JWT' });
    const body = this.base64UrlEncode(payload);
    const signature = this.signStr(`${header}.${body}`);
    
    return `${header}.${body}.${signature}`;
  }

  static verify(token) {
    const [header, body, signature] = token.split('.');
    const expectedSignature = this.signStr(`${header}.${body}`);
    
    if (signature !== expectedSignature) return null;
    
    return JSON.parse(Buffer.from(body, 'base64url').toString());
  }

  static signStr(str) {
    return createHmac('sha256', this.secret)
      .update(str)
      .digest('base64url');
  }

  static base64UrlEncode(obj) {
    return Buffer.from(JSON.stringify(obj)).toString('base64url');
  }
}