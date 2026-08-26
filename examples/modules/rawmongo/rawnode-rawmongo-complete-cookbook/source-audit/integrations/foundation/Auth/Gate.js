export class Gate {
    constructor() {
        this.abilities = new Map();
        this.beforeCallbacks = [];
    }

    define(ability, callback) {
        this.abilities.set(ability, callback);
        return this;
    }

    before(callback) {
        this.beforeCallbacks.push(callback);
        return this;
    }

    async allows(ability, user, ...args) {
        if (!user) return false;

        for (const hook of this.beforeCallbacks) {
            const result = await hook(user, ability, args);
            if (result !== undefined) return !!result;
        }

        if (!this.abilities.has(ability)) {
            return false;
        }

        const callback = this.abilities.get(ability);
        return await callback(user, ...args);
    }

    async denies(ability, user, ...args) {
        return !(await this.allows(ability, user, ...args));
    }
}
