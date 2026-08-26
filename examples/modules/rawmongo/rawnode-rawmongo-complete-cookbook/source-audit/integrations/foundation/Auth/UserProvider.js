export class UserProvider {
    constructor() {
        if (this.constructor === UserProvider) {
            throw new Error("Abstract class 'UserProvider' cannot be instantiated directly.");
        }
    }

    async retrieveById(identifier) {
        throw new Error("Method 'retrieveById' must be implemented.");
    }

    async retrieveByToken(identifier, token) {
        throw new Error("Method 'retrieveByToken' must be implemented.");
    }

    async updateRememberToken(user, token) {
        throw new Error("Method 'updateRememberToken' must be implemented.");
    }

    async retrieveByCredentials(credentials) {
        throw new Error("Method 'retrieveByCredentials' must be implemented.");
    }

    async validateCredentials(user, credentials) {
        throw new Error("Method 'validateCredentials' must be implemented.");
    }
}
