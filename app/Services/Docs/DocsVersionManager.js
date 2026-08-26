'use strict';

export class DocsVersionManager {
  constructor(config = {}) {
    this.config = config;
    this.versions = Object.freeze((config.versions || [config.defaultVersion || '1.x']).map(String));
    this.locales = Object.freeze((config.locales || [config.defaultLocale || 'en']).map(String));
  }

  validateVersion(value) {
    const version = String(value || this.config.defaultVersion || '1.x');
    if (!this.versions.includes(version)) {
      const error = new Error(`Unsupported documentation version: ${version}`);
      error.code = 'DOCS_VERSION_UNSUPPORTED';
      error.status = 404;
      throw error;
    }
    return version;
  }

  validateLocale(value) {
    const locale = String(value || this.config.defaultLocale || 'en');
    if (!this.locales.includes(locale)) {
      const error = new Error(`Unsupported documentation locale: ${locale}`);
      error.code = 'DOCS_LOCALE_UNSUPPORTED';
      error.status = 404;
      throw error;
    }
    return locale;
  }

  switchUrl(pathname, version) {
    const target = this.validateVersion(version);
    const segments = String(pathname || '').split('/').filter(Boolean);
    if (segments[0] !== 'docs') return `/docs/${target}`;
    segments[1] = target;
    return `/${segments.join('/')}`;
  }
}

export default DocsVersionManager;
