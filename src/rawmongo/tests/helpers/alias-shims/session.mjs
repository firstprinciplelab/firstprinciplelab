'use strict';
export class SessionManager {}
export class MemoryStore {}
export class NativeStore {}
export class MongoStore {}
const session = Object.freeze({ SessionManager, MemoryStore, NativeStore, MongoStore });
export default session;
