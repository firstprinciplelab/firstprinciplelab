'use strict';

export class CssStudioManager {
  constructor(options={}){this.manager=options.manager;}
  snapshot(){const css=this.manager;return Object.freeze({configuration:css.configuration.toJSON(),sheets:css.sheets(),tokens:css.tokens.snapshot(),themes:css.themes.snapshot(),ssr:css.ssr.snapshot(),metrics:css.metrics.snapshot(),doctor:css.doctor()});}
  inspectSheet(id){return this.manager.sheet(id);}
  inspectToken(name){const token=this.manager.tokens.snapshot().tokens.find((entry)=>entry.name===name)||null;return token?Object.freeze(token):null;}
  inspectTheme(name){const theme=this.manager.themes.get(name);return theme?Object.freeze({...theme,resolved:this.manager.themes.resolve(name),css:this.manager.themes.toCss(name)}):null;}
}
export default CssStudioManager;
