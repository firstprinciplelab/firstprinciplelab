'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "layouts.drafts.front-1",
  "file": "layouts/drafts/front-1.rnv",
  "hash": "31fababc2b426bfd210974c60f29930927995af8303dc74c79e4599cfdb72fa6",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 45,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 47,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<!doctype html>\n<html";
_out += "\n  lang=\"";
_out += escape(__rv_u((data.lang ?? 'en')));
_out += "\"";
_out += "\n  class=\"";
_out += "rawnode-front-layout ";
_out += escape(__rv_u((data.htmlClass ?? '')));
_out += "\"";
_out += "\n  dir=\"";
_out += escape(__rv_u((data.dir ?? 'ltr')));
_out += "\"";
_out += "\n  data-bs-theme=\"";
_out += escape(__rv_u((data.theme ?? 'dark')));
_out += "\"";
_out += "\n  data-rn-docs-skin=\"";
_out += escape(__rv_u((data.docsSkin ?? 'node-emerald')));
_out += "\"";
_out += "\n  data-assets-path=\"";
_out += escape(__rv_u((data.assetsPath ?? '/assets/')));
_out += "\"";
_out += "\n  data-template=\"front-pages-no-customizer\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, minimum-scale=1.0, viewport-fit=cover\" />\n\n    <title>";
_out += data.$sys.yield('title', data.title ?? 'RawNode — Node.js Extended');
_out += "</title>\n\n    <meta\n      name=\"description\"\n      content=\"@yield('description', description ?? 'RawNode is a sovereign, zero-dependency, dual-nature application platform built directly from Node.js primitives.')\" />\n    <meta name=\"robots\"";
_out += " content=\"";
_out += escape(__rv_u((data.robots ?? 'index, follow')));
_out += "\"";
_out += " />\n    <meta name=\"application-name\" content=\"RawNode\" />\n    <meta name=\"generator\" content=\"RawNode\" />\n    <meta name=\"color-scheme\" content=\"light dark\" />\n    <meta\n      name=\"theme-color\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.themeColorDark ?? '#0c121c')));
_out += "\"";
_out += "\n      data-theme-color-dark=\"";
_out += escape(__rv_u((data.themeColorDark ?? '#0c121c')));
_out += "\"";
_out += "\n      data-theme-color-light=\"";
_out += escape(__rv_u((data.themeColorLight ?? '#f4f7f5')));
_out += "\"";
_out += " />\n\n    <link rel=\"canonical\"";
_out += " href=\"";
_out += escape(__rv_u((data.canonicalUrl ?? data.currentUrl ?? '')));
_out += "\"";
_out += " />\n\n    <meta property=\"og:type\" content=\"website\" />\n    <meta property=\"og:site_name\" content=\"RawNode\" />\n    <meta property=\"og:title\" content=\"@yield('title', title ?? 'RawNode')\" />\n    <meta\n      property=\"og:description\"\n      content=\"@yield('description', description ?? 'Native Node.js. Fully extended.')\" />\n    <meta property=\"og:url\"";
_out += " content=\"";
_out += escape(__rv_u((data.canonicalUrl ?? data.currentUrl ?? '')));
_out += "\"";
_out += " />\n    ";
if (data.ogImage) {
_out += "\n      <meta property=\"og:image\"";
_out += " content=\"";
_out += escape(__rv_u((data.ogImage)));
_out += "\"";
_out += " />\n    ";
}
_out += "\n\n    <meta name=\"twitter:card\" content=\"summary_large_image\" />\n    <meta name=\"twitter:title\" content=\"@yield('title', title ?? 'RawNode')\" />\n    <meta\n      name=\"twitter:description\"\n      content=\"@yield('description', description ?? 'Native Node.js. Fully extended.')\" />\n\n    ";
_out += data.$sys.yield('meta');
_out += "\n    ";
_out += data.$sys.stack('meta');
_out += "\n\n    <link rel=\"icon\" type=\"image/x-icon\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('img/favicon/favicon.ico'))));
_out += "\"";
_out += " />\n    <link rel=\"apple-touch-icon\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('img/favicon/apple-touch-icon.png'))));
_out += "\"";
_out += " />\n\n    <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\" />\n    <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin />\n    <link\n      href=\"https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&amp;family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,500&amp;display=swap\"\n      rel=\"stylesheet\" />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/fonts/iconify-icons.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/demo.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/front-page.css'))));
_out += "\"";
_out += " />\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('css/rawnode-home.css'))));
_out += "?v=";
_out += escape(__rv_u((data.homeAssetVersion ?? '2')));
_out += "\"";
_out += "\n      data-rn-core />\n\n    ";
_out += data.$sys.yield('vendorstyle');
_out += "\n    ";
_out += data.$sys.stack('vendorstyle');
_out += "\n    ";
_out += data.$sys.yield('pagestyle');
_out += "\n    ";
_out += data.$sys.stack('pagestyle');
_out += "\n    ";
_out += data.$sys.stack('head');
_out += "\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/helpers.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/config.js'))));
_out += "\"";
_out += " data-rn-core></script>\n  </head>\n\n  <body";
_out += "\n    class=\"";
_out += "rawnode-home-body ";
_out += escape(__rv_u((data.bodyClass ?? '')));
_out += "\"";
_out += "\n    data-rn-home";
_out += "\n    data-search-url=\"";
_out += escape(__rv_u((data.docsSearchUrl ?? '/docs/search')));
_out += "\"";
_out += "\n    data-docs-url=\"";
_out += escape(__rv_u((data.docsUrl ?? '/docs/1.x')));
_out += "\"";
_out += ">\n    <a class=\"rn-home-skip-link\" href=\"#main-content\">Skip to main content</a>\n\n    <nav class=\"rn-home-navbar\" data-rn-home-navbar aria-label=\"Primary navigation\">\n      <div class=\"container-fluid rn-home-navbar-inner\">\n        <a class=\"rn-home-brand\"";
_out += " href=\"";
_out += escape(__rv_u((data.homeUrl ?? '/')));
_out += "\"";
_out += " aria-label=\"RawNode home\">\n          <span class=\"rn-home-brand-mark\" aria-hidden=\"true\">\n            <svg width=\"42\" height=\"30\" viewBox=\"0 0 42 30\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n              <path d=\"M8 4.5 16.5 1l8.5 3.5v9L16.5 17 8 13.5v-9Z\" fill=\"currentColor\" opacity=\".92\" />\n              <path d=\"M17 13.5 25.5 10l8.5 3.5v9L25.5 26 17 22.5v-9Z\" fill=\"currentColor\" opacity=\".58\" />\n              <circle cx=\"16.5\" cy=\"9\" r=\"2.25\" fill=\"#0c121c\" />\n              <circle cx=\"25.5\" cy=\"18\" r=\"2.25\" fill=\"#0c121c\" />\n              <path d=\"m18.3 10.4 5.35 5.15\" stroke=\"#0c121c\" stroke-width=\"1.8\" stroke-linecap=\"round\" />\n            </svg>\n          </span>\n          <span class=\"rn-home-brand-name\">RawNode</span>\n          <span class=\"rn-home-brand-badge\">Node.js Extended</span>\n        </a>\n\n        <button\n          type=\"button\"\n          class=\"rn-home-nav-toggle\"\n          data-bs-toggle=\"collapse\"\n          data-bs-target=\"#rnHomeNav\"\n          aria-controls=\"rnHomeNav\"\n          aria-expanded=\"false\"\n          aria-label=\"Toggle navigation\">\n          <i class=\"icon-base ti tabler-menu-2\"></i>\n        </button>\n\n        <div class=\"collapse navbar-collapse rn-home-nav-collapse\" id=\"rnHomeNav\">\n          <ul class=\"rn-home-nav-links\">\n            <li><a";
_out += " href=\"";
_out += escape(__rv_u((data.learnUrl ?? '/docs/1.x/getting-started')));
_out += "\"";
_out += ">Learn</a></li>\n            <li><a";
_out += " href=\"";
_out += escape(__rv_u((data.aboutUrl ?? '#platform')));
_out += "\"";
_out += ">About</a></li>\n            <li><a";
_out += " href=\"";
_out += escape(__rv_u((data.downloadUrl ?? '/docs/1.x/installation')));
_out += "\"";
_out += ">Download</a></li>\n            <li><a";
_out += " href=\"";
_out += escape(__rv_u((data.blogUrl ?? '/blog')));
_out += "\"";
_out += ">Blog</a></li>\n            <li><a";
_out += " href=\"";
_out += escape(__rv_u((data.docsUrl ?? '/docs/1.x')));
_out += "\"";
_out += ">Docs</a></li>\n            <li>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.contributeUrl ?? data.githubUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">\n                Contribute <i class=\"icon-base ti tabler-arrow-up-right icon-14px\"></i>\n              </a>\n            </li>\n          </ul>\n\n          <div class=\"rn-home-nav-actions\">\n            <button\n              type=\"button\"\n              class=\"rn-home-search-trigger\"\n              data-rn-home-search-open\n              aria-label=\"Search RawNode documentation\">\n              <i class=\"icon-base ti tabler-search\"></i>\n              <span>Search docs…</span>\n              <kbd>⌘ K</kbd>\n            </button>\n\n            <div class=\"dropdown\">\n              <button\n                type=\"button\"\n                class=\"rn-home-icon-button dropdown-toggle hide-arrow\"\n                id=\"rn-home-theme\"\n                data-bs-toggle=\"dropdown\"\n                aria-label=\"Change theme\">\n                <i class=\"icon-base ti tabler-moon-stars theme-icon-active\" data-icon=\"moon-stars\"></i>\n              </button>\n              <ul class=\"dropdown-menu dropdown-menu-end\" aria-labelledby=\"rn-home-theme\">\n                <li>\n                  <button type=\"button\" class=\"dropdown-item\" data-bs-theme-value=\"light\" aria-pressed=\"false\">\n                    <i class=\"icon-base ti tabler-sun me-2\" data-icon=\"sun\"></i>Light\n                  </button>\n                </li>\n                <li>\n                  <button type=\"button\" class=\"dropdown-item\" data-bs-theme-value=\"dark\" aria-pressed=\"true\">\n                    <i class=\"icon-base ti tabler-moon-stars me-2\" data-icon=\"moon-stars\"></i>Dark\n                  </button>\n                </li>\n                <li>\n                  <button type=\"button\" class=\"dropdown-item\" data-bs-theme-value=\"system\" aria-pressed=\"false\">\n                    <i class=\"icon-base ti tabler-device-desktop-analytics me-2\" data-icon=\"device-desktop-analytics\"></i>System\n                  </button>\n                </li>\n              </ul>\n            </div>\n\n            <a\n              class=\"rn-home-icon-button\"";
_out += "\n              href=\"";
_out += escape(__rv_u((data.githubUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += "\n              target=\"_blank\"\n              rel=\"noopener noreferrer\"\n              aria-label=\"RawNode on GitHub\">\n              <i class=\"icon-base ti tabler-brand-github\"></i>\n            </a>\n          </div>\n        </div>\n      </div>\n    </nav>\n\n    <main id=\"main-content\">\n      ";
_out += data.$sys.yield('content');
_out += "\n    </main>\n\n    <footer class=\"rn-home-footer\">\n      <div class=\"container-xxl\">\n        <div class=\"rn-home-footer-top\">\n          <div class=\"rn-home-footer-brand\">\n            <a class=\"rn-home-brand\"";
_out += " href=\"";
_out += escape(__rv_u((data.homeUrl ?? '/')));
_out += "\"";
_out += ">\n              <span class=\"rn-home-brand-mark\" aria-hidden=\"true\">\n                <svg width=\"38\" height=\"27\" viewBox=\"0 0 42 30\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n                  <path d=\"M8 4.5 16.5 1l8.5 3.5v9L16.5 17 8 13.5v-9Z\" fill=\"currentColor\" opacity=\".92\" />\n                  <path d=\"M17 13.5 25.5 10l8.5 3.5v9L25.5 26 17 22.5v-9Z\" fill=\"currentColor\" opacity=\".58\" />\n                </svg>\n              </span>\n              <span class=\"rn-home-brand-name\">RawNode</span>\n            </a>\n            <p>Native Node.js. Fully extended.</p>\n          </div>\n\n          <div class=\"rn-home-footer-links\">\n            <div>\n              <h6>Learn</h6>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.docsUrl ?? '/docs/1.x')));
_out += "\"";
_out += ">Documentation</a>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.quickStartUrl ?? '/docs/1.x/quick-start')));
_out += "\"";
_out += ">Quick Start</a>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.apiUrl ?? '/docs/1.x/api')));
_out += "\"";
_out += ">API Reference</a>\n            </div>\n            <div>\n              <h6>Project</h6>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.githubUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">GitHub</a>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.releasesUrl ?? 'https://github.com/rawnode/releases')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">Releases</a>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.contributeUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">Contribute</a>\n            </div>\n            <div>\n              <h6>Community</h6>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.communityUrl ?? 'https://github.com/rawnode/discussions')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">Discussions</a>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.securityUrl ?? '/docs/1.x/security')));
_out += "\"";
_out += ">Security</a>\n              <a";
_out += " href=\"";
_out += escape(__rv_u((data.supportUrl ?? '/docs/support')));
_out += "\"";
_out += ">Support</a>\n            </div>\n          </div>\n        </div>\n\n        <div class=\"rn-home-footer-bottom\">\n          <div class=\"rn-home-release-badges\">\n            <a";
_out += " href=\"";
_out += escape(__rv_u((data.stableReleaseUrl ?? data.releasesUrl ?? '#')));
_out += "\"";
_out += " class=\"rn-release-badge rn-release-badge-stable\">\n              <span>";
_out += "<!--rv:t:45-->";
_out += escape(__rv_u((data.stableVersion ?? 'v1.x')));
_out += "<!--/rv:t:45-->";
_out += "</span> Stable\n            </a>\n            <a";
_out += " href=\"";
_out += escape(__rv_u((data.nextReleaseUrl ?? '/docs/next')));
_out += "\"";
_out += " class=\"rn-release-badge rn-release-badge-next\">\n              <span>";
_out += "<!--rv:t:47-->";
_out += escape(__rv_u((data.nextVersion ?? 'Next')));
_out += "<!--/rv:t:47-->";
_out += "</span> Preview\n            </a>\n          </div>\n          <p>\n            © <span data-rn-current-year></span> RawNode contributors.\n            Built directly on Node.js primitives.\n          </p>\n        </div>\n      </div>\n    </footer>\n\n    <div\n      class=\"modal fade rn-home-search-modal\"\n      id=\"rnHomeSearchModal\"\n      tabindex=\"-1\"\n      aria-labelledby=\"rnHomeSearchTitle\"\n      aria-hidden=\"true\">\n      <div class=\"modal-dialog modal-dialog-centered modal-lg\">\n        <div class=\"modal-content\">\n          <div class=\"modal-header\">\n            <div>\n              <h5 class=\"modal-title\" id=\"rnHomeSearchTitle\">Search RawNode</h5>\n              <p class=\"mb-0 text-body-secondary\">Guides, API methods, configuration, CLI commands, and examples.</p>\n            </div>\n            <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n          </div>\n          <div class=\"modal-body p-0\">\n            <div class=\"rn-home-search-input-wrap\">\n              <i class=\"icon-base ti tabler-search\"></i>\n              <input\n                type=\"search\"\n                class=\"form-control\"\n                id=\"rnHomeSearchInput\"\n                placeholder=\"Search documentation…\"\n                autocomplete=\"off\" />\n              <kbd>Esc</kbd>\n            </div>\n            <div id=\"rnHomeSearchResults\" class=\"rn-home-search-results\" aria-live=\"polite\">\n              <div class=\"rn-home-search-empty\">\n                <i class=\"icon-base ti tabler-command\"></i>\n                <p>Start typing to search the RawNode documentation.</p>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/popper/popper.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/bootstrap.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-home.js'))));
_out += "?v=";
_out += escape(__rv_u((data.homeAssetVersion ?? '2')));
_out += "\"";
_out += "\n      data-rn-core></script>\n       <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app.js'))));
_out += "\"";
_out += "   \n      data-rn-core></script>\n\n    ";
_out += data.$sys.yield('vendorscript');
_out += "\n    ";
_out += data.$sys.stack('vendorscript');
_out += "\n    ";
_out += data.$sys.yield('pagescript');
_out += "\n    ";
_out += data.$sys.stack('pagescript');
_out += "\n  </body>\n</html>\n";
return _out;
}
