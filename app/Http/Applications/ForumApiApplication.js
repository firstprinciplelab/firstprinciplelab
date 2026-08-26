'use strict';
import { HttpApplicationDefinition } from '#http/studio/index.js';
export default class ForumApiApplication extends HttpApplicationDefinition { static id='forum.api'; static prefix='/api/forum'; static middleware=Object.freeze(['api']); static endpoints=Object.freeze([]); }
