'use strict';

import { createHash } from 'node:crypto';
import { AtomicCssCompiler } from './AtomicCssCompiler.js';
import { stableObject } from './StyleObject.js';

function digest(value) { return createHash('sha256').update(JSON.stringify(stableObject(value))).digest('hex'); }
function safeName(value) { const text = String(value || '').trim().replace(/[^a-zA-Z0-9._-]/g, '-'); if (!text) throw new TypeError('CSS recipe name is required.'); return text; }
function array(value) { return Array.isArray(value) ? value : value == null ? [] : [value]; }
function normalizeSlots(definition) { const slots = Array.isArray(definition.slots) ? definition.slots.map(String) : []; return slots.length ? [...new Set(['root', ...slots])] : ['root']; }
function slotStyle(value, slots) { if (!value || typeof value !== 'object' || Array.isArray(value)) return { root: value || {} }; const keys = Object.keys(value); if (keys.some((key) => slots.includes(key))) return Object.fromEntries(slots.map((slot) => [slot, value[slot] || {}])); return { root: value }; }
function matchesCompound(compound, selected) { for (const [key, expected] of Object.entries(compound.when || compound.variants || {})) { const actual = selected[key]; if (Array.isArray(expected) ? !expected.map(String).includes(String(actual)) : String(actual) !== String(expected)) return false; } return true; }
function classMap(slots){return Object.fromEntries(slots.map((slot)=>[slot,'']));}
function mergeClasses(target, source){for(const [slot,value] of Object.entries(source||{}))if(value)target[slot]=[target[slot],value].filter(Boolean).join(' ');return target;}

export class RecipeRegistry {
  constructor(options = {}) { this.atomic = options.atomic || new AtomicCssCompiler(options.atomicOptions || options); this.maxRecipes = Math.max(1, Number(options.maxRecipes || 10_000)); this.recipes = new Map(); this.metrics = options.metrics || null; this.frozen = false; }

  define(name, definition = {}) {
    if (this.frozen) throw Object.assign(new Error('CSS recipe registry is frozen.'), { code: 'CSS_RECIPES_FROZEN' });
    const id = safeName(name); if (!this.recipes.has(id) && this.recipes.size >= this.maxRecipes) throw Object.assign(new RangeError('CSS recipe limit exceeded.'), { code: 'CSS_RECIPE_LIMIT' });
    const slots = normalizeSlots(definition);
    const compileSlots = (value) => { const output=classMap(slots); for(const [slot,style] of Object.entries(slotStyle(value,slots))){ if(!slots.includes(slot)||!style||typeof style!=='object')continue; output[slot]=this.atomic.compile(style).className; } return Object.freeze(output); };
    const compiledVariants={}; for(const [variantName,choices] of Object.entries(definition.variants||{})){compiledVariants[variantName]={};for(const [choice,style] of Object.entries(choices||{}))compiledVariants[variantName][choice]=compileSlots(style);Object.freeze(compiledVariants[variantName]);}
    const rawCompounds=array(definition.compoundVariants).map((entry)=>structuredClone(entry));
    const compiledCompounds=rawCompounds.map((entry)=>Object.freeze({when:Object.freeze({...entry.when,...entry.variants}),classes:compileSlots(entry.css||entry.style||entry.slots||{})}));
    const normalized = Object.freeze({ id, slots:Object.freeze(slots), base:structuredClone(definition.base||{}), variants:structuredClone(definition.variants||{}), defaultVariants:Object.freeze({...(definition.defaultVariants||{})}), compoundVariants:Object.freeze(rawCompounds.map(Object.freeze)), metadata:Object.freeze({...(definition.metadata||{})}), hash:digest(definition), compiled:Object.freeze({base:compileSlots(definition.base||{}),variants:Object.freeze(compiledVariants),compounds:Object.freeze(compiledCompounds)}) });
    this.recipes.set(id,normalized);this.metrics?.gauge?.('recipes',this.recipes.size);return this;
  }

  get(name){return this.recipes.get(safeName(name))||null;}
  resolve(name,props={}){const recipe=this.get(name);if(!recipe)throw Object.assign(new Error(`CSS recipe '${name}' is not registered.`),{code:'CSS_RECIPE_NOT_FOUND'});const selected={...recipe.defaultVariants,...(props||{})};const classes=classMap(recipe.slots);mergeClasses(classes,recipe.compiled.base);for(const [variantName,choices] of Object.entries(recipe.compiled.variants)){const choice=selected[variantName];if(choice!=null)mergeClasses(classes,choices[String(choice)]);}for(const compound of recipe.compiled.compounds)if(matchesCompound({when:compound.when},selected))mergeClasses(classes,compound.classes);this.metrics?.inc?.('recipe_resolve_total');return Object.freeze({recipe:recipe.id,variants:Object.freeze({...selected}),className:classes.root||'',classes:Object.freeze(classes),cssText:'',created:Object.freeze([])});}
  freeze(){this.frozen=true;return this;}
  snapshot(){return Object.freeze({count:this.recipes.size,frozen:this.frozen,recipes:Object.freeze([...this.recipes.values()].map((entry)=>({id:entry.id,slots:[...entry.slots],base:structuredClone(entry.base),variants:structuredClone(entry.variants),defaultVariants:{...entry.defaultVariants},compoundVariants:structuredClone(entry.compoundVariants),metadata:{...entry.metadata},hash:entry.hash})))});}
}
export default RecipeRegistry;
