'use strict';

import { CodeHighlighterEnterpriseStudioManager } from './manager.js';
import { createCodeHighlighterEnterpriseCommandClasses } from './commands.js';
import { bind, resolve, tag } from './support.js';

export * from './support.js';
export * from './contracts.js';
export * from './registry.js';
export * from './markdown.js';
export * from './analysis.js';
export * from './generator.js';
export * from './manifest.js';
export * from './preview.js';
export * from './manager.js';
export * from './commands.js';

export function installCodeHighlighterEnterpriseStudio(app, options={}) {
  if (!app) throw new TypeError('installCodeHighlighterEnterpriseStudio() requires an application.');
  const existing=resolve(app,'code-highlighter.studio.enterprise');if(existing)return existing;
  const studio=new CodeHighlighterEnterpriseStudioManager({app,manager:options.manager||(()=>resolve(app,'code-highlighter')),settings:options.settings||{}});
  for(const [key,value] of Object.entries({
    'code-highlighter.studio.enterprise':studio,
    'codeHighlighter.studio.enterprise':studio,
    'highlighter.studio.enterprise':studio,
    'code-highlighter.studio.registry':studio.registry,
    'code-highlighter.studio.generator':studio.generator,
    'code-highlighter.studio.manifest':studio.manifest,
  })) bind(app,key,value);
  const classes=createCodeHighlighterEnterpriseCommandClasses();
  for(let index=0;index<classes.length;index+=1){const Command=classes[index];const instance=new Command(app,studio);const name=instance.signature.split(/\s+/)[0];const key=`command.code-highlighter.enterprise.${index}.${name.replace(/:/g,'.')}`;bind(app,key,instance);if(!tag(app,key,'console.command'))throw new Error(`Could not tag Highlighter Studio command [${name}].`);}
  try{if(typeof app.codeHighlighterStudio!=='function')Object.defineProperty(app,'codeHighlighterStudio',{configurable:true,value:()=>resolve(app,'code-highlighter.studio.enterprise')});}catch{}
  try{if(typeof app.codeHighlighterManifest!=='function')Object.defineProperty(app,'codeHighlighterManifest',{configurable:true,value:()=>resolve(app,'code-highlighter.studio.manifest')});}catch{}
  try{app.consoleNamespace?.('highlighter',{label:'Code Highlighter Studio',description:'Languages, themes, components, Markdown, SSR, workers, manifests, and release gates.',order:74});}catch{}
  if(options.provider)options.provider.enterpriseStudio=studio;
  return studio;
}

export function createCodeHighlighterEnterpriseStudio(options={}){return new CodeHighlighterEnterpriseStudioManager(options);}
export default {installCodeHighlighterEnterpriseStudio,createCodeHighlighterEnterpriseStudio,CodeHighlighterEnterpriseStudioManager};
