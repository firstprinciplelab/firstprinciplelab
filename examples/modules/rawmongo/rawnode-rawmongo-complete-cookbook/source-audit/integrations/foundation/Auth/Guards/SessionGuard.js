export class SessionGuard {
    /**
     * Create a new Session Guard.
     * @param {string} name - The guard name (e.g., 'web')
     * @param {Object} client - The context containing the session (req)
     * @param {Object} provider - The user provider
     */

    constructor(name, client, provider) {
        this.name = name;
        
        // Safety Check: Ensure session exists
        if (client && !client.session) {
            console.warn(`[SessionGuard] Warning: Request session is ${client.session}. SessionMiddleware might not be running.`);
            // Initialize a fallback to prevent crash, though auth won't persist
            this.session = {}; 
        } else {
            this.session = client.session;
        }

        this.provider = provider;
        this.userKey = 'login_' + name + '_' + (process.env.APP_KEY_HASH || '597f');
    }
 

    /**
     * Set the Gate instance for authorization checks.
     * @param {Object} gate
     * @returns {this}
     */
    setGate(gate) {
        this.gate = gate;
        return this;
    }

    /**
     * Determine if the current user is authenticated.
     * @returns {Promise<boolean>}
     */
    async check() {
        return (await this.user()) !== null;
    }

    /**
     * Get the currently authenticated user.
     * @returns {Promise<Object|null>}
     */
    async user() {
        if (this._user) {
            return this._user;
        }

        // FIX: Access session property directly instead of .get()
        const id = this.session[this.userKey];

        if (id) {
            this._user = await this.provider.retrieveById(id);
        }

        return this._user || null;
    }

    /**
     * Log a user into the application.
     * @param {Object} user
     */
    async login(user) {
        this.updateSession(user._id || user.id);
        this._user = user;
    }

    /**
     * Update the session with the user ID.
     * @param {string} id
     */
    updateSession(id) {
        // FIX: Assign property directly instead of .set()
        this.session[this.userKey] = id;
    }

    /**
     * Log the user out of the application.
     */
    async logout() {
        // FIX: Delete property directly
        delete this.session[this.userKey];
        this._user = null;
    }

    /**
     * Attempt to authenticate a user using the given credentials.
     * @param {Object} credentials
     * @returns {Promise<boolean>}
     */
    async attempt(credentials) {
        const user = await this.provider.retrieveByCredentials(credentials);

        if (!user) {
            return false;
        }

        if (await this.provider.validateCredentials(user, credentials)) {
            await this.login(user);
            return true;
        }

        return false;
    }
}
