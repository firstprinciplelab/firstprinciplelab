'use strict';
import { signal } from '../../reactive/libs/reactivity.js';

export function media(query){const text=String(query);const matcher=typeof matchMedia==='function'?matchMedia(text):null;const state=signal(!!matcher?.matches);const listener=(event)=>state.set(!!event.matches);matcher?.addEventListener?.('change',listener);state.query=text;state.dispose=()=>matcher?.removeEventListener?.('change',listener);return state;}
export function prefersDark(){return media('(prefers-color-scheme: dark)');}
export function prefersReducedMotion(){return media('(prefers-reduced-motion: reduce)');}
export function pointerFine(){return media('(pointer: fine)');}
export function viewport(){const read=()=>({width:globalThis.innerWidth||0,height:globalThis.innerHeight||0,dpr:globalThis.devicePixelRatio||1});const state=signal(read());let scheduled=false;const update=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;state.set(read());});};globalThis.addEventListener?.('resize',update,{passive:true});state.dispose=()=>globalThis.removeEventListener?.('resize',update);return state;}
export function container(element){const read=(entry=null)=>{const rect=entry?.contentRect||element?.getBoundingClientRect?.()||{width:0,height:0};return {width:rect.width,height:rect.height,inlineSize:entry?.contentBoxSize?.[0]?.inlineSize??rect.width,blockSize:entry?.contentBoxSize?.[0]?.blockSize??rect.height};};const state=signal(read());const observer=typeof ResizeObserver==='function'?new ResizeObserver((entries)=>state.set(read(entries[0]))):null;observer?.observe?.(element);state.dispose=()=>observer?.disconnect?.();return state;}
export default {media,prefersDark,prefersReducedMotion,pointerFine,viewport,container};
