"use strict";

// routes/docs/docs.js

import { Router } from "#Router";

Router.get('/', (req, res, next) => {
    res.docs('docs.index',{
        section: 'framework',
        docsSection: 'framework',
        docPath: 'index',
    })
});

Router.get('/docs/1.x', (req, res, next) => {
    res.docs('docs.index',{
        section: 'framework',
        docsSection: 'framework',
        docPath: 'index',
    })
});
export default Router;
