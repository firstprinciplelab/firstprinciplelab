
"use strict";

// app/Http/Live/InteractiveCounter.js

import { LiveComponent } from "#live";

export default class InteractiveCounter extends LiveComponent {
  static key = 'docs-interactive-counter';

 static view = {
  name: 'docs.live.interactive-counter',

  format: 'docs',
  trust: 'application',

  options: {
    /*
     * Maps to:
     * resources/views/layouts/live/docs.rnv
     */
    layout: 'layouts.live.docs',

    toc: true,
    tocDepth: 3,
    components: true,
    morph: false,
  },
};
}