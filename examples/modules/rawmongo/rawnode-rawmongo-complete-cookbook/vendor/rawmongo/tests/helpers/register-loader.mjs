'use strict';

import { register } from 'node:module';

register('./rawnode-loader.mjs', import.meta.url);
