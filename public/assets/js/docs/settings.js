document.addEventListener("DOMContentLoaded", () => {
    const escapeHtml = (unsafe) =>
        unsafe
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    document.querySelectorAll("pre code").forEach((block) => {
        let html = block.innerHTML;
        const store = {};
        let id = 0;
        const save = (content, type) => {
            const key = `__RP_TOKEN_${id++}__`;
            store[key] = { content, type };
            return key;
        };

        // 1. Strings & Comments
        html = html.replace(/(["'])(?:(?=(\\?))\2.)*?\1/g, (match) => save(match, "token-s"));
        html = html.replace(/(\/\/.*$|#.*$)/gm, (match) => save(match, "token-c"));

        // 2. Keywords
        const keywords =
            /\b(use|namespace|class|public|protected|private|function|return|new|extends|implements|static|const|var|let|if|else|elseif|foreach|for|while|switch|case|break|continue|try|catch|echo)\b/g;
        html = html.replace(keywords, `<span class="token-k">$1</span>`);

        // 3. Classes & Functions
        html = html.replace(/([A-Z][a-zA-Z0-9_]*)(?::| \s*\{)/g, (m) => {
            let c = m.replace(/[:\s\{]*$/, "");
            return `<span class="token-t">${c}</span>${m.substring(c.length)}`;
        });
        html = html.replace(/([a-zA-Z0-9_]+)\(/g, `<span class="token-f">$1</span>(`);
        html = html.replace(/(\$[a-zA-Z0-9_]+)/g, `<span class="token-v">$1</span>`);

        // 4. Restore
        Object.keys(store).forEach((key) => {
            html = html.replace(key, `<span class="${store[key].type}">${store[key].content}</span>`);
        });
        block.innerHTML = html;
    });
});
