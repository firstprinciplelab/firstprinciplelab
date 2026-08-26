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
  }

  async user() {
    if (this.currentUser) return this.currentUser;
    const tokenString = this.getTokenFromRequest();
    if (!tokenString) return null;

    if (this.tokenRepository) {
      const accessToken = await this.tokenRepository.findValid(tokenString, { type: this.options.type || 'api', req: this.req });
      if (!accessToken) return null;
      const user = await this.provider.retrieveById(accessToken.user_id);
      if (!user) return null;
      this.currentAccessToken = accessToken;
      this.currentUser = user;
      return user;
    }

    if (tokenString.includes('|')) {
      const [id, value] = tokenString.split('|');
      if (!id || !value) return null;
      this.currentUser = await this.provider.retrieveByToken(id, value, 'api');
      return this.currentUser;
    }

    this.currentUser = await this.provider.retrieveByToken(null, tokenString, 'api');
    return this.currentUser;
  }

  token() { return this.getTokenFromRequest(); }

  tokenCan(abilities) {
    if (!this.currentAccessToken) return false;
    const granted = this.currentAccessToken.abilities || [];
    if (granted.includes('*')) return true;
    const required = Array.isArray(abilities) ? abilities : String(abilities).split(',').map((x) => x.trim()).filter(Boolean);
    return required.every((ability) => granted.includes(ability));
  }

  getTokenFromRequest() {
    const headerName = String(this.options.header || 'authorization').toLowerCase();
    const headerVal = this.req?.headers?.[headerName];
    const prefix = this.options.bearerPrefix || 'Bearer ';
    const read = (v) => typeof v === 'string' && v.startsWith(prefix) ? v.slice(prefix.length).trim() : null;
    if (typeof headerVal === 'string') return read(headerVal);
    if (Array.isArray(headerVal)) for (const v of headerVal) { const t = read(v); if (t) return t; }

    if (this.options.queryKey && typeof this.req?.url === 'string' && this.req.url.includes('?')) {
      try {
        const u = new URL(this.req.url, `http://${this.req?.headers?.host || 'localhost'}`);
        return u.searchParams.get(this.options.queryKey);
      } catch {}
    }
    return null;
  }

  async validate() { return (await this.user()) !== null; }
  async setUser(user) { this.currentUser = user; return this; }
}
