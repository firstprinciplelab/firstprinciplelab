import { Guard } from './Guard.js';

export class TokenGuard extends Guard {
    constructor(name, provider, req) {
        super();
        this.name = name;
        this.provider = provider;
        this.req = req;
        this.currentUser = null;
    }

    async user() {
        if (this.currentUser) {
            return this.currentUser;
        }

        const tokenString = this.getTokenFromRequest();
        if (!tokenString) {
            return null;
        }

        const [id, value] = tokenString.split('|');
        if (!id || !value) {
            return null;
        }

        const user = await this.provider.retrieveByToken(id, value);
        if (user) {
            this.currentUser = user;
        }

        return this.currentUser;
    }

    getTokenFromRequest() {
        const header = this.req.headers['authorization'];
        if (!header) return null;

        if (header.startsWith('Bearer ')) {
            return header.substring(7);
        }
        return null;
    }
}
