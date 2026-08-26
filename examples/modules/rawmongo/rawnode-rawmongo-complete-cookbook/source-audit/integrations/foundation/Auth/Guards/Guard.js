export class Guard {
    constructor() {
        if (this.constructor === Guard) {
            throw new Error("Abstract class 'Guard' cannot be instantiated directly.");
        }
    }

    async check() {
        return (await this.user()) !== null;
    }

    async guest() {
        return !(await this.check());
    }

    async id() {
        const user = await this.user();
        return user ? user.id : null;
    }

    async user() {
        throw new Error("Method 'user' must be implemented.");
    }

    async validate(credentials = {}) {
        throw new Error("Method 'validate' must be implemented.");
    }

    async setUser(user) {
        throw new Error("Method 'setUser' must be implemented.");
    }

    setGate(gate) {
        this.gate = gate;
    }

    async can(ability, ...args) {
        if (!this.gate) {
            throw new Error("Gate is not defined on this guard.");
        }
        const user = await this.user();
        return this.gate.allows(ability, user, ...args);
    }

    async cannot(ability, ...args) {
        return !(await this.can(ability, ...args));
    }
}
