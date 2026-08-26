$(document).ready(function () {
    const toggleBtn = document.getElementById("dark-mode-toggle");
    const body = document.body;

    if (!toggleBtn) return;

    const icon = toggleBtn.querySelector("i");
    if (!icon) return;

    // Apply saved preference
    const saved = localStorage.getItem("theme");
    if (saved === "dark") {
        body.classList.add("dark");
        icon.classList.remove("fa-moon-o");
        icon.classList.add("fa-sun-o");
    } else {
        body.classList.remove("dark");
        icon.classList.remove("fa-sun-o");
        icon.classList.add("fa-moon-o");
    }

    toggleBtn.addEventListener("click", function () {
        const isDark = body.classList.toggle("dark");
        localStorage.setItem("theme", isDark ? "dark" : "light");

        icon.classList.toggle("fa-sun-o", isDark);
        icon.classList.toggle("fa-moon-o", !isDark);
    });

    // Auto-tag notes by title keywords (no markup changes needed)
    document.querySelectorAll(".note").forEach(function (note) {
        const titleEl = note.querySelector(".note-title");
        const title = (titleEl?.textContent || "").trim().toLowerCase();

        // You can tune these rules however you want:
        if (title.includes("warning") || title.includes("important") || title.includes("required")) {
            note.classList.add("note--warn");
            return;
        }

        if (
            title.includes("success") ||
            title.includes("done") ||
            title.includes("completed") ||
            title.includes("tip")
        ) {
            note.classList.add("note--success");
            return;
        }

        if (title.includes("danger") || title.includes("error") || title.includes("critical")) {
            note.classList.add("note--danger");
            return;
        }

        // Default
        note.classList.add("note--info");
    });

    // Optional: Auto-assign .note variants WITHOUT changing HTML

    // Auto-tag notes (no HTML changes needed)
    document.querySelectorAll(".note").forEach(function (note) {
        if (
            note.classList.contains("note--info") ||
            note.classList.contains("note--success") ||
            note.classList.contains("note--warn") ||
            note.classList.contains("note--danger")
        ) {
            return; // already tagged manually
        }

        const title = (note.querySelector(".note-title")?.textContent || "").trim().toLowerCase();

        if (!title) {
            note.classList.add("note--info");
            return;
        }

        // Tune keywords to your docs wording
        if (/(warn|warning|important|caution|required|attention)/.test(title)) {
            note.classList.add("note--warn");
        } else if (/(success|done|completed|tip)/.test(title)) {
            note.classList.add("note--success");
        } else if (/(error|danger|failed|critical)/.test(title)) {
            note.classList.add("note--danger");
        } else {
            note.classList.add("note--info");
        }
    });

    const nav = document.querySelector(".one-page-nav");
    if (!nav) return;

    // Find the parent "Servers" item (exact /servers, not /servers/xxx)
    const parentA = nav.querySelector('a[href$="/servers"]');
    if (!parentA) return;

    const parentLi = parentA.closest("li");
    const parentHref = parentA.getAttribute("href") || "";
    const prefix = parentHref.endsWith("/") ? parentHref : parentHref + "/";

    // Find all server child items anywhere in the nav
    const childLis = Array.from(nav.querySelectorAll("li")).filter((li) => {
        if (li === parentLi) return false;
        const a = li.querySelector(":scope > a[href]");
        const href = a?.getAttribute("href") || "";
        return href.startsWith(prefix);
    });

    if (!childLis.length) return;

    // Insert parent before the first child, so grouping appears where server items used to start
    childLis[0].before(parentLi);

    // Build submenu
    const sub = document.createElement("ul");
    sub.className = "one-page-subnav";

    let hasActiveChild = false;

    for (const li of childLis) {
        if (li.classList.contains("is-active")) hasActiveChild = true;
        sub.appendChild(li); // moves it
    }

    parentLi.classList.add("has-subnav", "is-collapsible");
    if (hasActiveChild) parentLi.classList.add("is-open");

    parentLi.appendChild(sub);

    // 2) Optional JS — "Real" Keyboard Highlight + Arrow Navigation
    (function () {
        const filterWrap = document.querySelector('.faq-filter[data-target="#my-faq"]');
        const input = filterWrap?.querySelector("input");
        const list = document.querySelector("#my-faq");

        if (!filterWrap || !input || !list) return;

        const getVisibleItems = function () {
            const items = Array.from(list.querySelectorAll(".faq-item"));
            return items.filter(function (li) {
                return li.offsetParent !== null && !li.hasAttribute("hidden");
            });
        };

        const getQuestion = function (li) {
            return li?.querySelector(".faq-question");
        };

        // Make questions focusable (so :focus-within + keyboard highlight works)
        const initFocusable = function () {
            list.querySelectorAll(".faq-question").forEach(function (q) {
                if (!q.hasAttribute("tabindex")) q.setAttribute("tabindex", "0");
                q.setAttribute("role", "button");
            });
        };

        const setSelected = function (li) {
            list.querySelectorAll(".faq-item.is-selected").forEach(function (x) {
                x.classList.remove("is-selected");
            });
            if (li) li.classList.add("is-selected");
        };

        const syncSelectedFromFocus = function () {
            const a = document.activeElement;
            const li = a?.closest?.(".faq-item");
            if (li && list.contains(li)) setSelected(li);
        };

        // Toggle "is-searching" class for browsers that don't support :has well
        const syncSearching = function () {
            const searching = input.value.trim().length > 0 || document.activeElement === input;
            list.classList.toggle("is-searching", searching);
        };

        initFocusable();
        syncSearching();

        input.addEventListener("input", syncSearching);
        input.addEventListener("focus", syncSearching);
        input.addEventListener("blur", function () {
            setTimeout(syncSearching, 0);
        });

        list.addEventListener("focusin", syncSelectedFromFocus);

        // Arrow navigation + actions
        list.addEventListener("keydown", function (e) {
            const key = e.key;

            if (key === "Escape") {
                e.preventDefault();
                input.focus();
                return;
            }

            if (key !== "ArrowDown" && key !== "ArrowUp" && key !== "Enter" && key !== " ") return;

            const items = getVisibleItems();
            if (!items.length) return;

            const active = document.activeElement;
            const currentLi = active?.closest?.(".faq-item");
            const idx = currentLi ? items.indexOf(currentLi) : -1;

            if (key === "Enter" || key === " ") {
                // Trigger the existing click handler (your template's FAQ JS)
                e.preventDefault();
                if (active?.classList?.contains("faq-question")) active.click();
                return;
            }

            // Move selection
            e.preventDefault();
            var nextIdx;
            if (key === "ArrowDown") {
                nextIdx = Math.min(items.length - 1, idx < 0 ? 0 : idx + 1);
            } else {
                nextIdx = Math.max(0, idx < 0 ? 0 : idx - 1);
            }

            const q = getQuestion(items[nextIdx]);
            if (q) q.focus();
        });

        // Mouse hover sets selected row (nice "palette" feel)
        list.addEventListener("mousemove", function (e) {
            const li = e.target.closest?.(".faq-item");
            if (li && list.contains(li) && li.offsetParent !== null) setSelected(li);
        });
    })();
});
