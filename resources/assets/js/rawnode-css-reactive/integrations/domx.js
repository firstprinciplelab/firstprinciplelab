'use strict';
import { use } from '../../reactive/libs/domx.js';
import { css } from '../index.js';
import { createThemeController } from '../design/ThemeController.js';
import { containerQuery } from '../runtime/ContainerQueries.js';
import { timeline } from '../runtime/MotionTimeline.js';
export function domxCss(options={}){return{name:'rawnode-css',install(domx){domx.css=css;domx.style=(template,...values)=>css(template,...values);domx.theme=options.themeController||createThemeController(options.theme||{});domx.containerQuery=containerQuery;domx.timeline=timeline;domx.cssScope=(element,handle)=>{handle?.applyScope?.(element);return element;};return()=>{if(!options.themeController)domx.theme?.close?.();};}};}
export function installDomxCss(options={}){return use(domxCss(options));}
export default domxCss;
