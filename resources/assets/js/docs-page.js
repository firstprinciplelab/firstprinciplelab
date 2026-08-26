"use strict";

/**
 * resources/assets/js/docs-page.js
 * -----------------------------------------------------------------------------
 * RawNode Docs UI bootstrap for full loads + SDSPA navigations.
 *
 * Why this exists:
 * - SDSPA navigation intentionally does NOT execute inline scripts.
 * - docs.rnv previously kept all docs UI behavior inside an inline script.
 * - This external module loads once, then rehydrates docs UI on:
 *   - DOMContentLoaded
 *   - raw:updated
 *   - raw:page
 */

const G = typeof globalThis !== "undefined" ? globalThis : window;

function normalizePath(value) {
  try {
    const url = new URL(value, window.location.origin);
    let path = url.pathname || "/";
    path = path.replace(/\/+$/, "");
    return path || "/";
  } catch {
    return "";
  }
}

function scopeToElement(root) {
  return root && root.nodeType ? root : document;
}

function findArticle(root = document) {
  const scope = scopeToElement(root);
  if (scope.matches && scope.matches(".js-doc-content")) return scope;
  return scope.querySelector ? scope.querySelector(".js-doc-content") : document.querySelector(".js-doc-content");
}

function enhanceMarkdownContent(root = document) {
  const article = findArticle(root);
  if (!article) return;

  article.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]").forEach((heading) => {
    if (!heading.querySelector(".fragment-identifier")) {
      const anchor = document.createElement("a");
      anchor.className = "fragment-identifier";
      anchor.href = "#" + heading.id;
      anchor.setAttribute("aria-label", "Link to this section");
      anchor.innerHTML = '<i class="fa fa-link" aria-hidden="true"></i>';
      heading.appendChild(anchor);
    }
  });

  article.querySelectorAll("table").forEach((table) => {
    table.classList.add("table", "table-striped");
    if (!table.parentElement || !table.parentElement.classList.contains("table-responsive")) {
      const wrapper = document.createElement("div");
      wrapper.className = "table-responsive";
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }
  });

  article.querySelectorAll("img").forEach((img) => {
    img.loading = img.loading || "lazy";
    if (!img.classList.contains("img-responsive")) {
      img.classList.add("img-responsive");
    }
  });

  article.querySelectorAll("a[href]").forEach((link) => {
    const href = link.getAttribute("href") || "";
    if (/^https?:\/\//i.test(href) && !link.hasAttribute("target")) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  });

  article.querySelectorAll("blockquote").forEach((quote) => {
    const firstParagraph = quote.querySelector("p");
    if (!firstParagraph) return;

    const raw = (firstParagraph.textContent || "").trim();
    const match = raw.match(/^\[!(NOTE|INFO|TIP|SUCCESS|WARN|WARNING|CAUTION|DANGER|ERROR)\]\s*/i);
    if (!match) return;

    const kind = String(match[1] || "").toLowerCase();
    let normalized = "info";
    let label = "Note";

    if (kind === "tip" || kind === "success") {
      normalized = "success";
      label = kind === "tip" ? "Tip" : "Success";
    } else if (kind === "warn" || kind === "warning" || kind === "caution") {
      normalized = "warning";
      label = kind === "caution" ? "Caution" : "Warning";
    } else if (kind === "danger" || kind === "error") {
      normalized = "danger";
      label = kind === "error" ? "Error" : "Danger";
    } else if (kind === "info") {
      normalized = "info";
      label = "Info";
    }

    firstParagraph.textContent = raw.replace(match[0], "").trim();

    const note = document.createElement("div");
    note.className = "note note-" + normalized;

    const title = document.createElement("div");
    title.className = "note-title";
    title.textContent = label;

    const description = document.createElement("div");
    description.className = "note-description";

    while (quote.firstChild) {
      description.appendChild(quote.firstChild);
    }

    note.appendChild(title);
    note.appendChild(description);
    quote.replaceWith(note);
  });
}

let tocObserver = null;

function activateToc(root = document) {
  if (tocObserver) {
    try { tocObserver.disconnect(); } catch {}
    tocObserver = null;
  }

  const scope = scopeToElement(root);
  const tocLinks = Array.prototype.slice.call(
    (scope.querySelectorAll ? scope.querySelectorAll(".js-doc-toc a[href^='#']") : [])
  );
  if (!tocLinks.length) return;

  const map = new Map();
  tocLinks.forEach((link) => {
    const id = decodeURIComponent((link.getAttribute("href") || "").slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    if (target) map.set(target, link);
  });

  function setActive(link) {
    tocLinks.forEach((entry) => {
      entry.classList.toggle("is-active", entry === link);
    });
  }

  if ("IntersectionObserver" in window && map.size) {
    tocObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActive(map.get(entry.target));
        }
      });
    }, {
      rootMargin: "0px 0px -70% 0px",
      threshold: [0, 1]
    });

    map.forEach((_link, heading) => {
      tocObserver.observe(heading);
    });
  }

  if (window.location.hash) {
    const initial = document.querySelector('.js-doc-toc a[href="' + window.location.hash + '"]');
    if (initial) setActive(initial);
  } else if (tocLinks[0]) {
    setActive(tocLinks[0]);
  }
}

function normalizeSidebarNav(root = document) {
  const scope = scopeToElement(root);
  const navRoot = (scope.matches && scope.matches(".one-page-nav")) ? scope :
    (scope.querySelector ? scope.querySelector(".one-page-nav") : document.querySelector(".one-page-nav"));
  if (!navRoot) return;

  navRoot.querySelectorAll("li").forEach((item) => {
    item.classList.remove("is-active", "is-open");
  });

  const currentPath = normalizePath(window.location.pathname || "/");

  navRoot.querySelectorAll("li").forEach((item) => {
    const sub = item.querySelector(":scope > ul");
    if (sub) {
      item.classList.add("has-subnav", "has-submenu");
      sub.classList.add("one-page-subnav");
    }

    const link = item.querySelector(":scope > a[href]");
    if (!link) return;

    const href = link.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#") return;

    const targetPath = normalizePath(href);
    if (!targetPath) return;

    if (targetPath === currentPath) {
      item.classList.add("is-active");

      let parent = item.parentElement ? item.parentElement.closest("li") : null;
      while (parent) {
        parent.classList.add("is-open");
        parent = parent.parentElement ? parent.parentElement.closest("li") : null;
      }
    }
  });
}

function bindOnce(el, key, fn) {
  if (!el) return;
  const flag = "__rnBound_" + key;
  if (el[flag]) return;
  el[flag] = true;
  fn();
}

function initDocsSidebarToggle(root = document) {
  const body = document.body;
  const scope = scopeToElement(root);
  const sidebar = (scope.matches && scope.matches(".js-doc-sidebar")) ? scope :
    (scope.querySelector ? scope.querySelector(".js-doc-sidebar") : document.querySelector(".js-doc-sidebar"));
  const mainButton = document.querySelector(".js-doc-sidebar-toggle");
  if (!body || !sidebar || !mainButton) return;

  const storageKey = "rawnode:docs:sidebar";
  const desktopQuery = window.matchMedia ? window.matchMedia("(min-width: 992px)") : null;

  function isDesktop() {
    return !desktopQuery || desktopQuery.matches;
  }

  function syncButton(isOpen) {
    mainButton.setAttribute("aria-expanded", isOpen ? "true" : "false");
    mainButton.innerHTML = isOpen
      ? '<i class="fa fa-bars" aria-hidden="true"></i> Hide navigation'
      : '<i class="fa fa-bars" aria-hidden="true"></i> Show navigation';
  }

  function readSavedState() {
    try {
      return localStorage.getItem(storageKey) !== "closed";
    } catch {
      return true;
    }
  }

  function applyState(isOpen) {
    const open = !!isOpen;
    const desktop = isDesktop();
    body.classList.toggle("docs-nav-collapsed", desktop && !open);
    syncButton(open);
  }

  function persistState(isOpen) {
    try {
      localStorage.setItem(storageKey, isOpen ? "open" : "closed");
    } catch {}
  }

  function toggle() {
    const next = body.classList.contains("docs-nav-collapsed");
    applyState(next);
    persistState(next);
  }

  applyState(readSavedState());

  bindOnce(mainButton, "docsSidebarToggle", () => {
    mainButton.addEventListener("click", toggle);
  });

  if (desktopQuery) {
    bindOnce(mainButton, "docsSidebarToggleMedia", () => {
      const handler = () => applyState(readSavedState());
      if (typeof desktopQuery.addEventListener === "function") {
        desktopQuery.addEventListener("change", handler);
      } else if (typeof desktopQuery.addListener === "function") {
        desktopQuery.addListener(handler);
      }
    });
  }
}

function initDocsHeaderToggle(root = document) {
  const body = document.body;
  const scope = scopeToElement(root);
  const header = (scope.matches && scope.matches(".js-doc-header")) ? scope :
    (scope.querySelector ? scope.querySelector(".js-doc-header") : document.querySelector(".js-doc-header"));
  const button = document.querySelector(".js-doc-header-toggle");
  if (!body || !header || !button) return;

  const storageKey = "rawnode:docs:header";

  function readSavedState() {
    try {
      return localStorage.getItem(storageKey) !== "closed";
    } catch {
      return true;
    }
  }

  function persistState(isOpen) {
    try {
      localStorage.setItem(storageKey, isOpen ? "open" : "closed");
    } catch {}
  }

  function syncButton(isOpen) {
    button.setAttribute("aria-expanded", isOpen ? "true" : "false");
    button.innerHTML = isOpen
      ? '<i class="fa fa-window-maximize" aria-hidden="true"></i> Hide header'
      : '<i class="fa fa-window-maximize" aria-hidden="true"></i> Show header';
  }

  function applyState(isOpen) {
    const open = !!isOpen;
    body.classList.toggle("docs-header-collapsed", !open);
    header.setAttribute("aria-hidden", open ? "false" : "true");
    syncButton(open);
  }

  function toggle() {
    const next = body.classList.contains("docs-header-collapsed");
    applyState(next);
    persistState(next);
  }

  applyState(readSavedState());

  bindOnce(button, "docsHeaderToggle", () => {
    button.addEventListener("click", toggle);
  });
}

function initDocsRailToggle(root = document) {
  const shell = document.querySelector(".js-doc-shell");
  const main = document.querySelector(".js-doc-main");
  const rail = document.querySelector(".js-doc-rail");
  const button = document.querySelector(".js-doc-rail-toggle");
  const closeButton = document.querySelector(".js-doc-rail-close");
  if (!shell || !main || !rail || !button) return;

  const storageKey = "rawnode:docs:rail";
  const desktopQuery = window.matchMedia ? window.matchMedia("(min-width: 992px)") : null;

  function isDesktop() {
    return !desktopQuery || desktopQuery.matches;
  }

  function readSavedState() {
    try {
      return localStorage.getItem(storageKey) === "open";
    } catch {
      return false;
    }
  }

  function persistState(isOpen) {
    try {
      localStorage.setItem(storageKey, isOpen ? "open" : "closed");
    } catch {}
  }

  function syncButton(isOpen) {
    button.setAttribute("aria-expanded", isOpen ? "true" : "false");
    button.innerHTML = isOpen
      ? '<i class="fa fa-list-ul" aria-hidden="true"></i> Hide page tools'
      : '<i class="fa fa-list-ul" aria-hidden="true"></i> Show page tools';
  }

  function applyDesktopState(isOpen) {
    shell.classList.toggle("is-rail-open", isOpen);
    shell.classList.toggle("is-rail-collapsed", !isOpen);

    main.classList.remove("col-lg-12", "col-md-12", "col-lg-9", "col-md-8");
    if (isOpen) {
      main.classList.add("col-lg-9", "col-md-8");
      rail.hidden = false;
    } else {
      main.classList.add("col-lg-12", "col-md-12");
      rail.hidden = true;
    }
  }

  function applyMobileState(isOpen) {
    shell.classList.toggle("is-rail-open", isOpen);
    shell.classList.toggle("is-rail-collapsed", !isOpen);
    shell.classList.toggle("is-rail-mobile-open", isOpen);

    main.classList.remove("col-lg-9", "col-md-8");
    main.classList.add("col-lg-12", "col-md-12");
    rail.hidden = !isOpen;

    if (isOpen) {
      window.requestAnimationFrame(() => {
        try {
          rail.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch {
          rail.scrollIntoView(true);
        }
      });
    }
  }

  function applyState(isOpen) {
    const open = !!isOpen;
    const desktop = isDesktop();
    shell.classList.remove("is-rail-mobile-open");

    if (desktop) applyDesktopState(open);
    else applyMobileState(open);

    syncButton(open);
  }

  function setState(isOpen, persist) {
    applyState(isOpen);
    if (persist !== false && isDesktop()) persistState(isOpen);
  }

  function initialState() {
    return isDesktop() ? readSavedState() : false;
  }

  setState(initialState(), false);

  bindOnce(button, "docsRailToggle", () => {
    button.addEventListener("click", () => {
      const isOpen = button.getAttribute("aria-expanded") !== "true";
      setState(isOpen, true);
    });
  });

  if (closeButton) {
    bindOnce(closeButton, "docsRailClose", () => {
      closeButton.addEventListener("click", () => setState(false, false));
    });
  }

  if (desktopQuery) {
    bindOnce(button, "docsRailToggleMedia", () => {
      const handler = () => setState(initialState(), false);
      if (typeof desktopQuery.addEventListener === "function") {
        desktopQuery.addEventListener("change", handler);
      } else if (typeof desktopQuery.addListener === "function") {
        desktopQuery.addListener(handler);
      }
    });
  }
}

function refreshDocsUi(root = document) {
  const run = () => {
    const article = findArticle(root);
    if (!article && !document.querySelector(".js-doc-shell")) return;

    initDocsSidebarToggle(root);
    initDocsHeaderToggle(root);
    initDocsRailToggle(root);
    enhanceMarkdownContent(root);
    activateToc(root);
    normalizeSidebarNav(root);
  };

  if (typeof queueMicrotask === "function") queueMicrotask(run);
  else setTimeout(run, 0);
}

document.addEventListener("DOMContentLoaded", () => refreshDocsUi(document));
document.addEventListener("raw:updated", (event) => refreshDocsUi(event?.detail?.component || document));
document.addEventListener("raw:page", (event) => refreshDocsUi(event?.detail?.container || document));

G.RawNodeDocsUi = {
  ...(G.RawNodeDocsUi || {}),
  refresh: refreshDocsUi,
  enhanceMarkdownContent,
  activateToc,
  normalizeSidebarNav,
};
