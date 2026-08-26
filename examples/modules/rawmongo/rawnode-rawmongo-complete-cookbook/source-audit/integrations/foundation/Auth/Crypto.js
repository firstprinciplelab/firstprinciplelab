import { scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const randomBytesAsync = promisify(randomBytes);

export class AuthCrypto {
    constructor(options = {}) {
        this.options = {
            saltLen: 16,
            keyLen: 64,
            cost: 16384,
            blockSize: 8,
            parallelization: 1,
            maxmem: 32 * 1024 * 1024,
            ...options
        };
    }

    async hash(password) {
        const salt = await randomBytesAsync(this.options.saltLen);
        const derivedKey = await scryptAsync(password, salt, this.options.keyLen, {
            N: this.options.cost,
            r: this.options.blockSize,
            p: this.options.parallelization,
            maxmem: this.options.maxmem,
        });
        return `scrypt:${salt.toString('hex')}:${derivedKey.toString('hex')}`;
    }

    async verify(password, storedHash) {
        if (!storedHash) return false;
        const parts = storedHash.split(':');
        if (parts.length !== 3) return false;

        const [alg, saltHex, hashHex] = parts;
        if (alg !== 'scrypt') {
            throw new Error(`Unsupported hash algorithm: ${alg}`);
        }

        const salt = Buffer.from(saltHex, 'hex');
        const originalHash = Buffer.from(hashHex, 'hex');

        const derivedKey = await scryptAsync(password, salt, this.options.keyLen, {
            N: this.options.cost,
            r: this.options.blockSize,
            p: this.options.parallelization,
            maxmem: this.options.maxmem,
        });

        return timingSafeEqual(originalHash, derivedKey);
    }

    async generateToken(size = 40) {
        const buffer = await randomBytesAsync(size);
        return buffer.toString('hex');
    }

    sign(data, secret) {
        return createHmac('sha256', secret).update(data).digest('hex');
    }

    secureCompare(a, b) {
        if (!a || !b || a.length !== b.length) return false;
        return timingSafeEqual(Buffer.from(a), Buffer.from(b));
    }
}
