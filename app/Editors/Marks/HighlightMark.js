'use strict';
export default class HighlightMark { static type = 'highlight'; register(schema) { schema.mark(HighlightMark.type, { priority: 100, inclusive: true }); } }
