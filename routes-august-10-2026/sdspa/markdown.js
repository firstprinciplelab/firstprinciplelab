'use strict';

import Markdown from "#app/Sdspa/Pages/Markdown.js";
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerMarkdownSdspaRoute(router) {
  return registerSdspaPage(router, Markdown);
}
