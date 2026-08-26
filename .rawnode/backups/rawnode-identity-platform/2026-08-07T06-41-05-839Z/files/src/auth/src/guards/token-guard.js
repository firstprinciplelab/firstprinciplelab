'use strict';

import { Guard } from './guard.js';

export class TokenGuard extends Guard {
  constructor(name, provider, req, options = {}) {
    super();
    this.name = name;
    this.provider = provider;
    this.req = req;
    this.options = { header: 'authorization', bearerPrefix: 'Bearer ', queryKey: null, ...options };
    this.currentUser = null;
    this.currentAccessToken = null;
    this.tokenRepository = this.options.tokenRepository || null;
    this._resolved = false;
    this._userPromise = null;
    this._tokenResolved = false;
    this._tokenString = null;
  }

  async hasCredentials() {
    return !!this.getTokenFromRequest();
  }

  async user() {
    if (this._resolved) return this.currentUser;
    if (this._userPromise) return await this._userPromise;
    this._userPromise = this._resolveUser().finally(() => {
      this._userPromise = null;
    });
    return await this._userPromise;
  }

  async _resolveUser() {
    const tokenString = this.getTokenFromRequest();
    if (!tokenString) {
      this.currentUser = null;
      this._resolved = true;
      return null;
    }

    if (this.tokenRepository) {
      const accessToken = await this.tokenRepository.findValid(tokenString, {
        type: this.options.type || 'api',
        req: this.req,
      });
      if (!accessToken) {
        this._resolved = true;
        return null;
      }
      const user = await this.provider.retrieveById(accessToken.user_id);
      if (!user) {
        this._resolved = true;
        return null;
      }
      this.currentAccessToken = accessToken;
      this.currentUser = user;
      this._resolved = true;
      return user;
    }

    if (tokenString.includes('|')) {
      const [id, value] = tokenString.split('|');
      if (!id || !value) {
        this._resolved = true;
        return null;
      }
      this.currentUser = await this.provider.retrieveByToken(id, value, 'api');
      this._resolved = true;
      return this.currentUser;
    }

    this.currentUser = await this.provider.retrieveByToken(null, tokenString, 'api');
    this._resolved = true;
    return this.currentUser;
  }

  token() { return this.getTokenFromRequest(); }

  tokenCan(abilities) {
    if (!this.currentAccessToken) return false;
    const granted = this.currentAccessToken.abilities || [];
    if (granted.includes('*')) return true;
    const required = Array.isArray(abilities)
      ? abilities
      : String(abilities).split(',').map((x) => x.trim()).filter(Boolean);
    return required.every((ability) => granted.includes(ability));
  }

  getTokenFromRequest() {
    if (this._tokenResolved) return this._tokenString;
    this._tokenResolved = true;

    const headerName = String(this.options.header || 'authorization').toLowerCase();
    const headerVal = this.req?.headers?.[headerName];
    const prefix = this.options.bearerPrefix || 'Bearer ';
    const read = (value) => {
      if (typeof value !== 'string') return null;
      const text = value.trim();
      return text.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase()
        ? text.slice(prefix.length).trim() || null
        : null;
    };
    if (typeof headerVal === 'string') this._tokenString = read(headerVal);
    else if (Array.isArray(headerVal)) {
      for (const value of headerVal) {
        const token = read(value);
        if (token) { this._tokenString = token; break; }
      }
    }

    if (!this._tokenString && this.options.queryKey && this.options.allowQueryToken === true && typeof this.req?.url === 'string' && this.req.url.includes('?')) {
      try {
        const url = new URL(this.req.url, `http://${this.req?.headers?.host || 'localhost'}`);
        this._tokenString = url.searchParams.get(this.options.queryKey);
      } catch {}
    }
    return this._tokenString;
  }

  async validate() { return (await this.user()) !== null; }

  async setUser(user) {
    this.currentUser = user || null;
    this._resolved = true;
    this._userPromise = null;
    return this;
  }

  forgetUser() {
    this.currentUser = null;
    this.currentAccessToken = null;
    this._resolved = false;
    this._userPromise = null;
    return this;
  }
}
