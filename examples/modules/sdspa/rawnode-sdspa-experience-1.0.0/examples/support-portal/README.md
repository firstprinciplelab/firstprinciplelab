# Support Portal

This complete application demonstrates one application definition, one shell definition, three page definitions, automatic layout data, automatic menus, server-side authorization, direct first-load rendering, and same-shell SDSPA navigation.

Development can use bounded definition discovery with no route file. Production runs `node raw sdspa:compile` and boots from the compiled application manifest. `routes/explicit.js` is an alternative explicit registrar; do not load it together with auto-routes.
