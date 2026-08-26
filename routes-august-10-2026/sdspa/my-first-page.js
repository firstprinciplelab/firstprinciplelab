"use strict";

// routes/sdspa/my-first-page.js
import MyFirstPage from "#app/Sdspa/Pages/MyFirstPage.js";
export default function registerMyFirstPageSdspaRoute(router) {
    router.sdspa("/my-first-page", MyFirstPage.view, {
        name: "my-first-page",
        format: MyFirstPage.format,
        layout: MyFirstPage.layout,
        target: MyFirstPage.target,
        layoutTarget: MyFirstPage.layoutTarget,
        assets: MyFirstPage.assets,
        modules: MyFirstPage.modules,
        regions: MyFirstPage.regions,
        props: (req, res) =>
            MyFirstPage.resolveData
                ? MyFirstPage.resolveData({
                      app: req?.app || res?.app || null,
                      request: req,
                      params: req?.params || {},
                      query: req?.query || {},
                      signal: req?.signal || null,
                  })
                : {},
    });
}
