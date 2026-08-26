import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

export class Hash {
  /**
   * Hash a plain text string.
   * Format: salt:hash
   */
  static async make(plainText) {
    const salt = randomBytes(16).toString('hex');
    const buf = await scryptAsync(plainText, salt, 64);
    return `${salt}:${buf.toString('hex')}`;
  }

  /**
   * Check a plain text string against a hash.
   */
  static async check(plainText, storedHash) {
    const [salt, hash] = storedHash.split(':');
    const keyBuffer = Buffer.from(hash, 'hex');
    const derivedKey = await scryptAsync(plainText, salt, 64);
    return timingSafeEqual(keyBuffer, derivedKey);
  }
}