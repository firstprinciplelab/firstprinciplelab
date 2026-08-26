'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class NavigationVisualState { constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries || 1000)); this.states = new Map(); } set(route, snapshot) { const key = String(route); this.states.delete(key); this.states.set(key, snapshot); while (this.states.size > this.maxEntries) this.states.delete(this.states.keys().next().value); return snapshot; } get(route) { return this.states.get(String(route)) || null; } delete(route) { return this.states.delete(String(route)); } snapshot() { return deepFreeze({ count: this.states.size, routes: [...this.states.keys()] }); } }
export default NavigationVisualState;
