'use strict';
export class LocaleLayoutPlanner { plan(input = {}) { const locale = String(input.locale || 'en'); const direction = input.direction || (RTL.has(locale.split('-')[0]) ? 'rtl' : 'ltr'); const verbose = ['de','fi','ru','fr'].includes(locale.split('-')[0]); return Object.freeze({ locale, direction, attributes: { lang: locale, dir: direction, 'data-rn-locale-density': verbose ? 'expanded' : 'normal' }, tokens: verbose ? { 'layout.label-min': '8rem' } : {} }); } }
const RTL = new Set(['ar','fa','he','ur']); export default LocaleLayoutPlanner;
