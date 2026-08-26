import { UserProvider } from '../UserProvider.js';

export class MemoryUserProvider extends UserProvider {
    constructor(hasher, users = []) {
        super();
        this.hasher = hasher;
        this.users = new Map();
        
        users.forEach(user => {
            this.users.set(String(user.id), user);
        });
    }

    async retrieveById(identifier) {
        return this.users.get(String(identifier)) || null;
    }

    async retrieveByToken(identifier, token) {
        const user = this.users.get(String(identifier));
        if (!user) return null;

        if (user.remember_token === token) {
            return user;
        }

        if (user.api_token_hash) {
            const { createHash } = await import('node:crypto');
            const incomingHash = createHash('sha256').update(token).digest('hex');
            
            if (this.hasher.secureCompare(incomingHash, user.api_token_hash)) {
                return user;
            }
        }
        return null;
    }

    async updateRememberToken(user, token) {
        const storedUser = this.users.get(String(user.id));
        if (storedUser) {
            storedUser.remember_token = token;
            this.users.set(String(user.id), storedUser);
        }
    }

    async retrieveByCredentials(credentials) {
        for (const user of this.users.values()) {
            const matches = Object.keys(credentials).every(key => {
                if (key === 'password') return true;
                return user[key] === credentials[key];
            });
            if (matches) return user;
        }
        return null;
    }

    async validateCredentials(user, credentials) {
        return await this.hasher.verify(credentials.password, user.password);
    }
}
