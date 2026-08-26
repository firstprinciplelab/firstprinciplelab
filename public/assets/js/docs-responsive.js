(function () {
    function normalizePath(value) {
        try {
            var url = new URL(value, window.location.origin);
            var path = url.pathname || "/";
            path = path.replace(/\/+$/, "");
            return path || "/";
        } catch (err) {
            return "";
        }
    }

    function storageGet(key, fallback) {
        try {
            var value = localStorage.getItem(key);
            return value == null ? fallback : value;
        } catch (err) {
            return fallback;
        }
    }

    function storageSet(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (err) {}
    }

    function enhanceMarkdownContent() {
        var article = document.querySelector(".js-doc-content");
        if (!article) return;

        article.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]").forEach(function (heading) {
            if (!heading.querySelector(".fragment-identifier")) {
                var anchor = document.createElement("a");
                anchor.className = "fragment-identifier";
                anchor.href = "#" + heading.id;
                anchor.setAttribute("aria-label", "Link to this section");
                anchor.innerHTML = '<i class="fa fa-link" aria-hidden="true"></i>';
                heading.appendChild(anchor);
            }
        });

        article.querySelectorAll("table").forEach(function (table) {
            table.classList.add("table", "table-striped");
            if (!table.parentElement || !table.parentElement.classList.contains("table-responsive")) {
                var wrapper = document.createElement("div");
                wrapper.className = "table-responsive";
                wrapper.setAttribute("tabindex", "0");
                wrapper.setAttribute("aria-label", "Scrollable documentation table");
                table.parentNode.insertBefore(wrapper, table);
                wrapper.appendChild(table);
            }
        });

        article.querySelectorAll("img").forEach(function (img) {
            img.loading = img.loading || "lazy";
            img.decoding = img.decoding || "async";
            if (!img.classList.contains("img-responsive")) {
                img.classList.add("img-responsive");
            }
        });

        article.querySelectorAll("a[href]").forEach(function (link) {
            var href = link.getAttribute("href") || "";
            if (/^https?:\/\//i.test(href) && !link.hasAttribute("target")) {
                link.setAttribute("target", "_blank");
                link.setAttribute("rel", "noopener noreferrer");
            }
        });

        article.querySelectorAll("blockquote").forEach(function (quote) {
            var firstParagraph = quote.querySelector("p");
            if (!firstParagraph) return;

            var raw = (firstParagraph.textContent || "").trim();
            var match = raw.match(/^\[!(NOTE|INFO|TIP|SUCCESS|WARN|WARNING|CAUTION|DANGER|ERROR)\]\s*/i);
            if (!match) return;

            var kind = String(match[1] || "").toLowerCase();
            var normalized = "info";
            var label = "Note";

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

            var note = document.createElement("div");
            note.className = "note note-" + normalized;

            var title = document.createElement("div");
            title.className = "note-title";
            title.textContent = label;

            var description = document.createElement("div");
            description.className = "note-description";

            while (quote.firstChild) {
                description.appendChild(quote.firstChild);
            }

            note.appendChild(title);
            note.appendChild(description);
            quote.replaceWith(note);
        });
    }

    function activateToc() {
        var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.js-doc-toc a[href^="#"]'));
        if (!tocLinks.length) return;

        var map = new Map();

        tocLinks.forEach(function (link) {
            var id = decodeURIComponent((link.getAttribute("href") || "").slice(1));
            if (!id) return;
            var target = document.getElementById(id);
            if (target) map.set(target, link);
        });

        function setActive(link) {
            tocLinks.forEach(function (entry) {
                entry.classList.toggle("is-active", entry === link);
            });
        }

        if ("IntersectionObserver" in window && map.size) {
            var observer = new IntersectionObserver(
                function (entries) {
                    entries.forEach(function (entry) {
                        if (entry.isIntersecting) {
                            setActive(map.get(entry.target));
                        }
                    });
                },
                {
                    rootMargin: "0px 0px -70% 0px",
                    threshold: [0, 1],
                }
            );

            map.forEach(function (_link, heading) {
                observer.observe(heading);
            });
        }

        if (window.location.hash) {
            var initial = document.querySelector('.js-doc-toc a[href="' + window.location.hash + '"]');
            if (initial) setActive(initial);
        } else if (tocLinks[0]) {
            setActive(tocLinks[0]);
        }
    }

    function normalizeSidebarNav() {
        var root = document.querySelector(".one-page-nav");
        if (!root) return;

        var currentPath = normalizePath(window.location.pathname || "/");

        root.querySelectorAll("li").forEach(function (item) {
            var sub = item.querySelector(":scope > ul");
            if (sub) {
                item.classList.add("has-subnav", "has-submenu");
                sub.classList.add("one-page-subnav");
            }

            var link = item.querySelector(":scope > a[href]");
            if (!link) return;

            var href = link.getAttribute("href") || "";
            if (!href || href.charAt(0) === "#") return;

            var targetPath = normalizePath(href);
            if (!targetPath) return;

            if (targetPath === currentPath) {
                item.classList.add("is-active");
                link.setAttribute("aria-current", "page");

                var parent = item.parentElement ? item.parentElement.closest("li") : null;
                while (parent) {
                    parent.classList.add("is-open");
                    parent = parent.parentElement ? parent.parentElement.closest("li") : null;
                }
            }
        });
    }

    function initResponsiveDocsUi() {
        var body = document.body;
        var shell = document.querySelector(".js-doc-shell");
        var sidebar = document.querySelector(".js-doc-sidebar");
        var sidebarButton = document.querySelector(".js-doc-sidebar-toggle");
        var sidebarBackdrop = document.querySelector(".js-doc-sidebar-backdrop");
        var sidebarClose = document.querySelector(".js-doc-sidebar-close");

        var rail = document.querySelector(".js-doc-rail");
        var railButton = document.querySelector(".js-doc-rail-toggle");
        var railBackdrop = document.querySelector(".js-doc-rail-backdrop");
        var railClose = document.querySelector(".js-doc-rail-close");

        var desktopQuery = window.matchMedia ? window.matchMedia("(min-width: 992px)") : null;
        var sidebarKey = "rawnode:docs:sidebar:desktop";
        var railKey = "rawnode:docs:rail:desktop";

        if (!body || !shell) return;

        function isDesktop() {
            return !desktopQuery || desktopQuery.matches;
        }

        function syncScrollLock() {
            var lock =
                body.classList.contains("docs-mobile-sidebar-open") || body.classList.contains("docs-mobile-rail-open");
            body.classList.toggle("docs-scroll-locked", lock);
        }

        function syncSidebarButton(isOpen) {
            if (!sidebarButton) return;
            sidebarButton.setAttribute("aria-expanded", isOpen ? "true" : "false");
            sidebarButton.innerHTML = isOpen
                ? '<i class="fa fa-bars" aria-hidden="true"></i> Hide navigation'
                : '<i class="fa fa-bars" aria-hidden="true"></i> Show navigation';
        }

        function syncRailButton(isOpen) {
            if (!railButton) return;
            railButton.setAttribute("aria-expanded", isOpen ? "true" : "false");
            railButton.innerHTML = isOpen
                ? '<i class="fa fa-list-ul" aria-hidden="true"></i> Hide page tools'
                : '<i class="fa fa-list-ul" aria-hidden="true"></i> Show page tools';
        }

        function setSidebarState(isOpen, options) {
            var open = !!isOpen;
            var opts = options || {};
            var desktop = isDesktop();

            if (desktop) {
                body.classList.toggle("docs-nav-collapsed", !open);
                body.classList.remove("docs-mobile-sidebar-open");
                if (opts.persist !== false) {
                    storageSet(sidebarKey, open ? "open" : "closed");
                }
            } else {
                body.classList.remove("docs-nav-collapsed");
                body.classList.toggle("docs-mobile-sidebar-open", open);
            }

            if (sidebar) {
                sidebar.setAttribute("aria-hidden", open ? "false" : "true");
            }

            syncSidebarButton(open);
            syncScrollLock();
        }

        function setRailState(isOpen, options) {
            if (!rail || !railButton) return;

            var open = !!isOpen;
            var opts = options || {};
            var desktop = isDesktop();

            shell.classList.toggle("is-rail-open", desktop && open);
            shell.classList.toggle("is-rail-collapsed", !desktop || !open);

            if (desktop) {
                rail.hidden = !open;
                body.classList.remove("docs-mobile-rail-open");
                if (opts.persist !== false) {
                    storageSet(railKey, open ? "open" : "closed");
                }
            } else {
                rail.hidden = false;
                body.classList.toggle("docs-mobile-rail-open", open);
            }

            rail.setAttribute("aria-hidden", open ? "false" : "true");
            syncRailButton(open);
            syncScrollLock();
        }

        function readDesktopSidebarState() {
            return storageGet(sidebarKey, "open") !== "closed";
        }

        function readDesktopRailState() {
            return storageGet(railKey, "closed") === "open";
        }

        function syncToViewport() {
            if (isDesktop()) {
                setSidebarState(readDesktopSidebarState(), { persist: false });
                if (rail && railButton) {
                    setRailState(readDesktopRailState(), { persist: false });
                }
            } else {
                setSidebarState(false, { persist: false });
                if (rail && railButton) {
                    setRailState(false, { persist: false });
                }
            }
        }

        if (sidebarButton) {
            sidebarButton.addEventListener("click", function () {
                if (isDesktop()) {
                    setSidebarState(body.classList.contains("docs-nav-collapsed"), { persist: true });
                    return;
                }

                if (body.classList.contains("docs-mobile-rail-open")) {
                    setRailState(false, { persist: false });
                }

                setSidebarState(!body.classList.contains("docs-mobile-sidebar-open"), { persist: false });
            });
        }

        if (railButton && rail) {
            railButton.addEventListener("click", function () {
                if (isDesktop()) {
                    setRailState(!shell.classList.contains("is-rail-open"), { persist: true });
                    return;
                }

                if (body.classList.contains("docs-mobile-sidebar-open")) {
                    setSidebarState(false, { persist: false });
                }

                setRailState(!body.classList.contains("docs-mobile-rail-open"), { persist: false });
            });
        }

        if (sidebarBackdrop) {
            sidebarBackdrop.addEventListener("click", function () {
                setSidebarState(false, { persist: false });
            });
        }

        if (railBackdrop) {
            railBackdrop.addEventListener("click", function () {
                setRailState(false, { persist: false });
            });
        }

        if (sidebarClose) {
            sidebarClose.addEventListener("click", function () {
                setSidebarState(false, { persist: false });
            });
        }

        if (railClose) {
            railClose.addEventListener("click", function () {
                setRailState(false, { persist: false });
            });
        }

        if (sidebar) {
            sidebar.addEventListener("click", function (event) {
                var link = event.target.closest("a[href]");
                if (!link || isDesktop()) return;
                setSidebarState(false, { persist: false });
            });
        }

        if (rail) {
            rail.addEventListener("click", function (event) {
                var link = event.target.closest("a[href]");
                if (!link || isDesktop()) return;
                setRailState(false, { persist: false });
            });
        }

        document.addEventListener("keydown", function (event) {
            if (event.key !== "Escape") return;
            if (body.classList.contains("docs-mobile-sidebar-open")) {
                setSidebarState(false, { persist: false });
            }
            if (body.classList.contains("docs-mobile-rail-open")) {
                setRailState(false, { persist: false });
            }
        });

        if (desktopQuery && typeof desktopQuery.addEventListener === "function") {
            desktopQuery.addEventListener("change", syncToViewport);
        } else if (desktopQuery && typeof desktopQuery.addListener === "function") {
            desktopQuery.addListener(syncToViewport);
        }

        syncToViewport();
    }

    document.addEventListener("DOMContentLoaded", function () {
        normalizeSidebarNav();
        enhanceMarkdownContent();
        activateToc();
        initResponsiveDocsUi();
    });
})();
