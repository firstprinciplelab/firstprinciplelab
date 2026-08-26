'use strict';

// resources/assets/js/reactive/core/Route.js
/**
 * Server Route Helper
 * Tells the SSR engine which view to render for a request.
 */
export class Route {
    /**
     * Maps a URL path to a View Name.
     * @param {string} viewName - The name of the view (e.g. 'home', 'users/profile')
     * @param {object} [defaultData] - Optional static data to pass
     */
    static view(viewName, defaultData = {}) {
        // We do NOT ask for 'next' here. 
        // We simply set the data and return, letting the Router know "We matched!"
        return async (req, res) => {
            // Allow dot-notation here too (Route.view("chat.user"))
            let _name = String(viewName ?? "").trim().replace(/\\/g, "/").replace(/\./g, "/");
            _name = _name.replace(/\/+/g, "/").replace(/^\//, "").replace(/\/$/, "");

            // Resolve "." / ".." safely
            const _parts = [];
            for (const seg of _name.split("/")) {
                if (!seg || seg === ".") continue;
                if (seg === "..") { _parts.pop(); continue; }
                _parts.push(seg);
            }
            _name = _parts.join("/");

            req.view = {
                name: _name,
                data: defaultData
            };

        };
    }
}
