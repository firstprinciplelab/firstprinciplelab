
'use strict';

// src/rawmongo/utils/observer.js

import { EventEmitter } from 'node:events';
// Singleton global observer for internal driver events (monitoring, logging)
export const observer = new EventEmitter();
