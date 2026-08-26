'use strict';
// app/Http/Controllers/HomeController.js
function normalizeDocsRoot(value) {
  const normalized = String(value || '/docs/1.x').trim() || '/docs/1.x';
  return normalized === '/' ? '/' : normalized.replace(/\/+$/g, '');
}

function configuredUrl(name, fallback) {
  const value = process.env[name];
  return value == null || String(value).trim() === ''
    ? fallback
    : String(value).trim();
}

function moduleDocsUrl(docsRoot, slug, envName) {
  return configuredUrl(envName, `${docsRoot}#primitive-${slug}`);
}

function groupDocsUrl(docsRoot, group, envName) {
  return configuredUrl(envName, `${docsRoot}#primitive-group-${group}`);
}

export default class HomeController {


   static properties = ['auth'];


    constructor(auth = null) {
    this.auth = auth;
  }
  async index(req, res) {

     const user = req.authUser || req.user || { name: 'Team' };
    const docsUrl = normalizeDocsRoot(process.env.DOCS_URL);

    return res.render('home', {
      user,
      title: 'RawNode — Node.js Extended',
      description:
        'RawNode is a sovereign, zero-dependency, dual-nature application ' +
        'platform built directly from Node.js primitives, with independent ' +
        'server and browser MVC runtimes.',

      canonicalUrl: process.env.APP_URL || 'https://rawnodejs.com',
      homeUrl: '/',
      docsUrl,
      docsSearchUrl: configuredUrl('DOCS_SEARCH_URL', '/docs/search'),
      quickStartUrl: configuredUrl('DOCS_QUICK_START_URL', docsUrl),
      apiUrl: configuredUrl('DOCS_API_URL', docsUrl),

      foundationUrl: moduleDocsUrl(
        docsUrl,
        'foundation',
        'DOCS_FOUNDATION_URL',
      ),
      httpUrl: moduleDocsUrl(docsUrl, 'http', 'DOCS_HTTP_URL'),
      rawmongoUrl: configuredUrl(
        'DOCS_RAWMONGO_URL',
        `${docsUrl}/rawmongo`,
      ),
      securityUrl: groupDocsUrl(
        docsUrl,
        'security',
        'DOCS_SECURITY_URL',
      ),
      realtimeUrl: groupDocsUrl(
        docsUrl,
        'realtime-ui',
        'DOCS_REALTIME_URL',
      ),

      eventsUrl: moduleDocsUrl(
        docsUrl,
        'events',
        'DOCS_EVENTS_URL',
      ),
      liveUrl: moduleDocsUrl(docsUrl, 'live', 'DOCS_LIVE_URL'),
      reactiveUrl: moduleDocsUrl(
        docsUrl,
        'reactive',
        'DOCS_REACTIVE_URL',
      ),
      viewUrl: moduleDocsUrl(docsUrl, 'view', 'DOCS_VIEW_URL'),
      isomorphismUrl: configuredUrl('DOCS_ISOMORPHISM_URL', docsUrl),
      servicesUrl: groupDocsUrl(
        docsUrl,
        'business',
        'DOCS_SERVICES_URL',
      ),
      philosophyUrl: configuredUrl('DOCS_PHILOSOPHY_URL', docsUrl),

      unifiedUrl: moduleDocsUrl(
        docsUrl,
        'unified',
        'DOCS_UNIFIED_URL',
      ),
      routingUrl: groupDocsUrl(
        docsUrl,
        'networking',
        'DOCS_ROUTING_URL',
      ),
      wsRoutingUrl: moduleDocsUrl(
        docsUrl,
        'ws',
        'DOCS_WS_ROUTING_URL',
      ),
      tcpRoutingUrl: moduleDocsUrl(
        docsUrl,
        'tcp',
        'DOCS_TCP_ROUTING_URL',
      ),
      udpRoutingUrl: moduleDocsUrl(
        docsUrl,
        'udp',
        'DOCS_UDP_ROUTING_URL',
      ),

      cliUrl: moduleDocsUrl(docsUrl, 'cli', 'DOCS_CLI_URL'),
      consoleUrl: moduleDocsUrl(
        docsUrl,
        'console',
        'DOCS_CONSOLE_URL',
      ),

      testUrl: moduleDocsUrl(docsUrl, 'test', 'DOCS_TEST_URL'),
      fakerUrl: moduleDocsUrl(docsUrl, 'faker', 'DOCS_FAKER_URL'),

      configUrl: moduleDocsUrl(docsUrl, 'config', 'DOCS_CONFIG_URL'),
      dotenvUrl: moduleDocsUrl(docsUrl, 'dotenv', 'DOCS_DOTENV_URL'),
      loggerUrl: moduleDocsUrl(docsUrl, 'logger', 'DOCS_LOGGER_URL'),
      colorsUrl: moduleDocsUrl(docsUrl, 'colors', 'DOCS_COLORS_URL'),

      pmUrl: moduleDocsUrl(docsUrl, 'pm', 'DOCS_PM_URL'),

      fsUrl: moduleDocsUrl(docsUrl, 'fs', 'DOCS_FS_URL'),
      mailUrl: moduleDocsUrl(docsUrl, 'mail', 'DOCS_MAIL_URL'),
      paymentUrl: moduleDocsUrl(
        docsUrl,
        'payment',
        'DOCS_PAYMENT_URL',
      ),
      phoneUrl: moduleDocsUrl(docsUrl, 'phone', 'DOCS_PHONE_URL'),

      validatorUrl: moduleDocsUrl(
        docsUrl,
        'validator',
        'DOCS_VALIDATOR_URL',
      ),
      editorUrl: moduleDocsUrl(docsUrl, 'editor', 'DOCS_EDITOR_URL'),

      githubUrl:
        process.env.RAWNODE_GITHUB_URL || 'https://github.com/rawnode',
      contributeUrl:
        process.env.RAWNODE_CONTRIBUTE_URL || 'https://github.com/rawnode',
      releasesUrl:
        process.env.RAWNODE_RELEASES_URL ||
        'https://github.com/rawnode/releases',
      communityUrl:
        process.env.RAWNODE_COMMUNITY_URL ||
        'https://github.com/rawnode/discussions',

      stableVersion: process.env.RAWNODE_STABLE_VERSION || 'v1.x',
      nextVersion: process.env.RAWNODE_NEXT_VERSION || 'Next',

      docsSkin: process.env.DOCS_SKIN || 'node-emerald',
      homeAssetVersion: process.env.HOME_ASSET_VERSION || '3',
      themeColorDark: '#0c121c',
      themeColorLight: '#f4f7f5',
    });
  }
}
