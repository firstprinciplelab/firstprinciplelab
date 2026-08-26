import assert from "node:assert/strict";

import { highlight } from "../resources/assets/js/highlighter/engine.js";
import {
  getTheme,
  resolveThemeKey,
  themeKeys,
  themes,
} from "../resources/assets/js/highlighter/themes.js";

assert.equal(resolveThemeKey("rawnode"), "rawnode-auto");
assert.equal(resolveThemeKey("node-emerald"), "rawnode-auto");
assert.equal(resolveThemeKey("emerald-dark"), "rawnode-emerald");
assert.equal(themeKeys[0], "rawnode-auto");

const auto = getTheme("rawnode-auto");
assert.equal(auto.name, "RawNode Emerald (Auto)");
assert.match(auto.colors.bg, /--rn-docs-code-bg/);
assert.match(auto.colors.keyword, /--rn-code-keyword/);
assert.equal(themes["rawnode-emerald"].colors.bg, "#0b111a");

const js = highlight("const active = true;", "js");
assert.match(js, /data-token="keyword"/);
assert.match(js, /data-scope="keyword keyword.control"/);
assert.match(js, /rp-token-boolean/);

const rnv = highlight("@live('Counter')", "rawpress");
assert.match(rnv, /data-token="live"|data-token="directive"/);

console.log("RawNode Emerald highlighter smoke test passed.", {
  themes: themeKeys.length,
  defaultTheme: themeKeys[0],
});