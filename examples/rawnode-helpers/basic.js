'use strict';

import { blank, dataGet, duration, str, seq } from '../index.js';

console.log(blank(' '));
console.log(dataGet({ framework: { name: 'RawNode' } }, 'framework.name'));
console.log(duration('250ms').milliseconds);
console.log(String(str('RawNode Helper Fabric').slug()));
console.log(seq([1, 2, 3, 4]).filter((value) => value % 2 === 0).toArray());
