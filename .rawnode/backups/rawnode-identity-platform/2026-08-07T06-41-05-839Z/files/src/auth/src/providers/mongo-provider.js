import { UserProvider } from './user-provider.js';
import { ObjectId } from '#rawmongo';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

const subtle = globalThis.crypto?.subtle ?? null;
const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function isSafeFieldName(name) {
    return typeof name === 'string' && name.length > 0 && !name.includes('.') && !name.startsWith('$');
}

function isScalar(value) {
    const t = typeof value;
    return (
        value === null ||
        t === 'string' ||
        t === 'number' ||
        t === 'boolean'
    );
}

function maybeObjectId(value, enabled) {
    if (!enabled) return value;
    if (value instanceof ObjectId) return value;

    if (typeof value === 'string' && value.length === 24) {
        // Cheap hex check (avoid regex)
        for (let i = 0; i < 24; i++) {
            const c = value.charCodeAt(i);
            const isNum = c >= 48 && c <= 57;
            const isLower = c >= 97 && c <= 102;
            const isUpper = c >= 65 && c <= 70;
            if (!isNum && !isLower && !isUpper) return value;
        }
        try {
            return new ObjectId(value);
        } catch {
            return value;
        }
    }

    return value;
}

async function sha256Hex(input) {
    const s = typeof input === 'string' ? input : String(input ?? '');
    if (subtle && encoder) {
        const ab = await subtle.digest('SHA-256', encoder.encode(s));
        return Buffer.from(new Uint8Array(ab)).toString('hex');
    }
    return createHash('sha256').update(s).digest('hex');
}

function normalizeUser(doc, idField) {
    if (!doc) return null;

    // Keep the doc mostly as-is, but ensure `id` exists (DX + guard compatibility)
    // If idField is "_id", map it to string `id`
    if (doc.id === undefined) {
        if (idField === '_id' && doc._id != null) {
            return { ...doc, id: String(doc._id) };
        }
        if (doc[idField] != null) {
            return { ...doc, id: String(doc[idField]) };
        }
    }

    return doc;
}

/**
 * Mongo-backed provider for RawMongo.
 *
 * Expected config shape (matches your config/auth.js):
 * {
 *   driver: "mongo",
 *   collection: "users",
 *   idField: "_id",
 *   passwordField: "password",
 *   rememberTokenField: "remember_token",
 *   apiTokenHashField: "api_token_hash",
 *   objectId: true
 * }
 */
export class MongoUserProvider extends UserProvider {
    /**
     * @param {Function} dbResolver () => rawmongo db
     * @param {import('../crypto.js').AuthCrypto} hasher
     * @param {object} options
     */
    constructor(dbResolver, hasher, options = {}) {
        super();

        if (typeof dbResolver !== 'function') {
            throw new Error(`[auth][mongo-provider] dbResolver must be a function returning a db instance.`);
        }

        this.dbResolver = dbResolver;
        this.hasher = hasher;

        this.collection = options.collection || 'users';
        this.idField = options.idField || '_id';

        this.passwordField = options.passwordField || 'password';
        this.rememberTokenField = options.rememberTokenField || 'remember_token';
        this.apiTokenHashField = options.apiTokenHashField || 'api_token_hash';

        // If false, do not auto-convert 24-hex strings into ObjectId
        this.objectId = options.objectId !== false;
    }

    _col() {
        const db = this.dbResolver();
        if (!db || typeof db.collection !== 'function') {
            throw new Error(`[auth][mongo-provider] dbResolver() did not return a db with .collection().`);
        }
        return db.collection(this.collection);
    }

    _normalizeId(identifier) {
        return maybeObjectId(identifier, this.objectId && this.idField === '_id');
    }

    async retrieveById(identifier) {
        const col = this._col();
        const id = this._normalizeId(identifier);

        const doc = await col.findOne({ [this.idField]: id });
        return normalizeUser(doc, this.idField);
    }

    async retrieveByToken(identifier, token) {
        if (!token) return null;

        const user = await this.retrieveById(identifier);
        if (!user) return null;

        // Remember-token style (plain compare)
        const remember = user[this.rememberTokenField];
        if (typeof remember === 'string' && remember.length > 0) {
            if (this.hasher.secureCompare(String(remember), String(token))) return user;
        }

        // API token style (sha256 compare)
        const storedHash = user[this.apiTokenHashField];
        if (typeof storedHash === 'string' && storedHash.length > 0) {
            const tokenHash = await sha256Hex(token);
            if (this.hasher.secureCompare(String(storedHash), String(tokenHash))) return user;
        }

        return null;
    }

    async updateRememberToken(user, token) {
        if (!user) return;

        const col = this._col();

        // Determine identifier to update by
        const identifier =
            user[this.idField] ??
            user._id ??
            user.id;

        if (identifier === undefined || identifier === null) return;

        const id = this._normalizeId(identifier);

        await col.updateOne(
            { [this.idField]: id },
            { $set: { [this.rememberTokenField]: String(token ?? '') } }
        );
    }

    async retrieveByCredentials(credentials) {
        if (!credentials || typeof credentials !== 'object') return null;

        // Build a safe filter:
        // - exclude password field
        // - drop mongo-operator keys ($...) and dotted keys
        const filter = {};

        for (const [k, v] of Object.entries(credentials)) {
            if (k === this.passwordField || k === 'password') continue;
            if (!isSafeFieldName(k)) continue;
            if (v === undefined) continue;
            if (!isScalar(v)) continue;

            filter[k] = v;
        }

        if (Object.keys(filter).length === 0) return null;

        const col = this._col();
        const doc = await col.findOne(filter);
        return normalizeUser(doc, this.idField);
    }

    async validateCredentials(user, credentials) {
        if (!user || !credentials || typeof credentials !== 'object') return false;

        const plain = credentials.password ?? credentials[this.passwordField];
        if (typeof plain !== 'string' || plain.length === 0) return false;

        const hashed = user[this.passwordField] ?? user.password_hash ?? user.password;
        if (typeof hashed !== 'string' || hashed.length === 0) return false;

        const ok = await this.hasher.verify(plain, hashed);
        if (ok && this.hasher.needsRehash(hashed)) {
            const next = await this.hasher.hash(plain);
            const identifier = user[this.idField] ?? user._id ?? user.id;
            if (identifier !== undefined && identifier !== null) {
                await this._col().updateOne(
                    { [this.idField]: this._normalizeId(identifier) },
                    { $set: { [this.passwordField]: next } }
                );
            }
        }
        return ok;
    }

    async updateToken(user, token, { type = 'api', field } = {}) {
        if (!user) return;
        const identifier = user[this.idField] ?? user._id ?? user.id;
        if (identifier === undefined || identifier === null) return;
        const id = this._normalizeId(identifier);
        const updateField = type === 'remember' ? (field || this.rememberTokenField) : (field || this.apiTokenHashField);
        const value = type === 'remember'
            ? String(token ?? '')
            : this.hasher.tokenHash(String(token ?? ''), { method: this.options?.tokenHash });
        await this._col().updateOne({ [this.idField]: id }, { $set: { [updateField]: value } });
    }
}
