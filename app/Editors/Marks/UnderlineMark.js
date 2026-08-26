'use strict';
export default class UnderlineMark { static type = 'underline'; register(schema) { schema.mark(UnderlineMark.type, { priority: 100, inclusive: true }); } }
