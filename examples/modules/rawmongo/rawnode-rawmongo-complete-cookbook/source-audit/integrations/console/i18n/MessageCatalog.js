'use strict';

export class MessageCatalog {
  constructor(options = {}) {
    this.locale = options.locale || 'en';
    this.fallback = options.fallback || 'en';
    this.catalogs = new Map();
    this.register('en', {
      'command.not_found': 'Command "{command}" not found.',
      'command.unavailable': 'Command [{command}] is unavailable.',
      'command.cancelled': 'Command [{command}] was cancelled.',
      'command.timeout': 'Command [{command}] exceeded its deadline.',
    });
    for (const [locale, messages] of Object.entries(options.catalogs || {})) this.register(locale, messages);
  }
  register(locale, messages = {}) { this.catalogs.set(String(locale), { ...(this.catalogs.get(String(locale)) || {}), ...messages }); return this; }
  get(key, replacements = {}, locale = this.locale) {
    const message = this.catalogs.get(locale)?.[key] ?? this.catalogs.get(this.fallback)?.[key] ?? key;
    return String(message).replace(/\{([^}]+)\}/g, (_match, name) => replacements[name] ?? `{${name}}`);
  }
  setLocale(locale) { this.locale = String(locale); return this; }
}
export default MessageCatalog;
