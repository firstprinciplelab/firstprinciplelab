'use strict';

function nameOf(value) { const name=String(value||'').trim(); if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) throw Object.assign(new TypeError(`Invalid CSS theme name '${name}'.`), { code:'CSS_THEME_NAME_INVALID' }); return name; }
function deepMerge(...inputs) { const out={}; for (const input of inputs) for (const [k,v] of Object.entries(input||{})) out[k]=v&&typeof v==='object'&&!Array.isArray(v)&&out[k]&&typeof out[k]==='object'?deepMerge(out[k],v):v; return out; }
export class ThemeRegistry {
  constructor(options={}) { this.tokens=options.tokens; this.attribute=options.attribute||'data-rn-theme'; this.maxThemes=Math.max(1,Number(options.maxThemes||1000)); this.themes=new Map(); this.frozen=false; this.metrics=options.metrics||null; }
  define(name, values={}, options={}) { if(this.frozen) throw Object.assign(new Error('CSS theme registry is frozen.'),{code:'CSS_THEMES_FROZEN'}); const key=nameOf(name); if(!this.themes.has(key)&&this.themes.size>=this.maxThemes) throw Object.assign(new RangeError('CSS theme limit exceeded.'),{code:'CSS_THEME_LIMIT'}); this.themes.set(key,Object.freeze({name:key,extends:options.extends?nameOf(options.extends):null,values:structuredClone(values||{}),selector:options.selector||null,media:options.media||null,metadata:Object.freeze({...options.metadata})})); this.metrics?.gauge?.('themes',this.themes.size); return this; }
  get(name){return this.themes.get(nameOf(name))||null;}
  resolve(name, trail=[]) { const key=nameOf(name); if(trail.includes(key)) throw Object.assign(new Error(`CSS theme inheritance cycle: ${[...trail,key].join(' -> ')}`),{code:'CSS_THEME_CYCLE'}); const theme=this.get(key); if(!theme) throw Object.assign(new Error(`CSS theme '${key}' is not registered.`),{code:'CSS_THEME_NOT_FOUND'}); const base=theme.extends?this.resolve(theme.extends,[...trail,key]):{}; return deepMerge(base,theme.values); }
  selector(name){const theme=this.get(name); return theme?.selector||`[${this.attribute}="${name}"]`;}
  toCss(name){const theme=this.get(name); if(!theme)return''; const css=this.tokens.toCss(this.selector(name),this.resolve(name)); return theme.media?`@media ${theme.media} {\n${css}\n}`:css;}
  allCss(){return [...this.themes.keys()].map((name)=>this.toCss(name)).filter(Boolean).join('\n');}
  freeze(){this.frozen=true;return this;}
  snapshot(){return {attribute:this.attribute,frozen:this.frozen,count:this.themes.size,themes:[...this.themes.values()].map((theme)=>({...theme,values:structuredClone(theme.values)}))};}
}
export default ThemeRegistry;
