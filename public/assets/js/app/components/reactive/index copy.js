'use strict';

import { reactiveComponents } from '#reactive/component';
import Counter from './Counter.js';
import PairedCounterClient from '../../../live/components/PairedCounterClient.js';

reactiveComponents.register(Counter);
reactiveComponents.register(PairedCounterClient);

export { Counter, PairedCounterClient };
export default reactiveComponents;
