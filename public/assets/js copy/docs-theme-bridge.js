"use strict";

/**
 * resources/assets/js/docs-theme-bridge.js
 * -----------------------------------------------------------------------------
 * Re-initializes the VSDocs/theme behaviors that only normally run on full page
 * load via all.js. SDSPA navigation swaps DOM without re-running those bootstraps,
 * so docs pages can look partially unstyled until a manual refresh.
 */

const G = typeof globalThis !== "undefined" ? globalThis : window;

function get$() {
  return G.jQuery || G.$ || null;
}

function scopeToElement(root) {
  return root && root.nodeType ? root : document;
}

function hasDocsShell(root = document) {
  const scope = scopeToElement(root);
  if (scope.matches && (scope.matches(".js-doc-shell") || scope.matches(".js-doc-content"))) return true;
  return !!(scope.querySelector && (scope.querySelector(".js-doc-shell") || scope.querySelector(".js-doc-content")));
}

function bindOnce(el, key, fn) {
  if (!el) return;
  const flag = "__rnDocsTheme_" + key;
  if (el[flag]) return;
  el[flag] = true;
  fn();
}

function ensureFixedSidebarWrapper(sidebar) {
  if (!sidebar || !sidebar.parentElement) return null;
  if (sidebar.parentElement.classList.contains("js-sidebar-wrapper")) return sidebar.parentElement;

  const wrapper = document.createElement("div");
  wrapper.className = "js-sidebar-wrapper";
  sidebar.parentElement.insertBefore(wrapper, sidebar);
  wrapper.appendChild(sidebar);
  return wrapper;
}

function updateFixedSidebar(sidebar) {
  if (!sidebar || !sidebar.offsetParent) return;

  const wrapper = ensureFixedSidebarWrapper(sidebar);
  if (wrapper) wrapper.style.height = `${sidebar.offsetHeight}px`;

  const parent = sidebar.parentElement;
  if (parent) sidebar.style.width = `${parent.clientWidth}px`;

  const layout = sidebar.closest(".js-layout") || document.body;
  const additionalOffset = 30;
  const topDistance = window.pageYOffset || document.documentElement.scrollTop || 0;
  const layoutRect = layout.getBoundingClientRect();
  const layoutTop = topDistance + layoutRect.top - additionalOffset;
  const layoutHeight = layout.offsetHeight || document.body.offsetHeight;
  const sidebarHeight = sidebar.offsetHeight;
  const heightLeft = topDistance + sidebarHeight - layoutHeight - layoutTop;

  if (topDistance > layoutTop && heightLeft <= 0) {
    sidebar.classList.add("sidebar-is-fixed");
    sidebar.classList.remove("sidebar-is-bottom");
  } else if (topDistance > layoutTop && heightLeft > 0) {
    sidebar.classList.remove("sidebar-is-fixed");
    sidebar.classList.add("sidebar-is-bottom");
  } else {
    sidebar.classList.remove("sidebar-is-fixed", "sidebar-is-bottom");
  }
}

function initFixedSidebars(root = document) {
  const scope = scopeToElement(root);
  const sidebars = scope.querySelectorAll ? scope.querySelectorAll(".js-sidebar-fixed") : [];
  if (!sidebars.length) return;

  sidebars.forEach((sidebar) => {
    ensureFixedSidebarWrapper(sidebar);
    updateFixedSidebar(sidebar);
  });

  bindOnce(window, "fixedSidebarResize", () => {
    let timer = null;
    window.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        document.querySelectorAll(".js-sidebar-fixed").forEach(updateFixedSidebar);
      }, 150);
    });
  });

  bindOnce(window, "fixedSidebarScroll", () => {
    window.addEventListener("scroll", () => {
      document.querySelectorAll(".js-sidebar-fixed").forEach(updateFixedSidebar);
    }, { passive: true });
  });
}

function initDocsVersionMenu(root = document) {
  const scope = scopeToElement(root);
  const widgets = scope.querySelectorAll ? scope.querySelectorAll(".js-docs-version") : [];
  if (!widgets.length) return;

  widgets.forEach((widget, idx) => {
    const current = widget.querySelector(".js-docs-current-version");
    const list = widget.querySelector(".js-docs-version-list");
    if (!current || !list) return;

    bindOnce(current, `docsVersionCurrent_${idx}`, () => {
      current.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const visible = list.style.display === "block" || list.classList.contains("is-open");
        list.style.display = visible ? "none" : "block";
        list.classList.toggle("is-open", !visible);
      });
    });

    bindOnce(document.body, `docsVersionBody_${idx}`, () => {
      document.body.addEventListener("click", () => {
        list.style.display = "none";
        list.classList.remove("is-open");
      });
    });
  });
}

function initVerticalMenus(root = document) {
  const $ = get$();
  const scope = scopeToElement(root);
  const menus = scope.querySelectorAll ? scope.querySelectorAll(".js-menu-vertical") : [];
  if (!menus.length) return;

  menus.forEach((menu) => {
    menu.querySelectorAll("li").forEach((li) => {
      if (li.querySelector(":scope > ul")) li.classList.add("has-children");
    });

    if ($ && $.fn && $.fn.tendina && !menu.__rnDocsThemeTendina) {
      try {
        $(menu).tendina({
          animate: false,
          activeMenu: ".selected",
          openCallback: function () {
            document.querySelectorAll(".js-sidebar-fixed").forEach(updateFixedSidebar);
          },
        });
        menu.__rnDocsThemeTendina = true;
      } catch {}
    }

    if ($ && $.fn && $.fn.ReSmenu && !menu.__rnDocsThemeReSmenu) {
      try {
        const prependTo = menu.getAttribute("data-prepend-to") || undefined;
        const selectOption = menu.getAttribute("data-select") || undefined;
        $(menu).ReSmenu({
          maxWidth: 974,
          prependTo,
          menuClass: "vertical-menu-select",
          selectId: "vertical-menu-dropdown",
          activeClass: "selected",
          selectOption,
        });
        menu.__rnDocsThemeReSmenu = true;
      } catch {}
    }
  });
}

function nudgeThemeAfterSwap() {
  try {
    window.dispatchEvent(new Event("resize"));
  } catch {}

  const $ = get$();
  try {
    if ($ && $.fn) $(window).trigger("resize");
  } catch {}
}

function refreshDocsTheme(root = document) {
  const run = () => {
    if (!hasDocsShell(root)) return;
    initVerticalMenus(root);
    initDocsVersionMenu(root);
    initFixedSidebars(root);
    nudgeThemeAfterSwap();
  };

  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => requestAnimationFrame(run));
  } else if (typeof queueMicrotask === "function") {
    queueMicrotask(run);
  } else {
    setTimeout(run, 0);
  }
}

document.addEventListener("DOMContentLoaded", () => refreshDocsTheme(document));
document.addEventListener("raw:updated", (event) => refreshDocsTheme(event?.detail?.component || document));
document.addEventListener("raw:page", (event) => refreshDocsTheme(event?.detail?.container || document));

G.RawNodeDocsTheme = {
  ...(G.RawNodeDocsTheme || {}),
  refresh: refreshDocsTheme,
};
