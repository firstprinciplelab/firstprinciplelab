'use strict';
import { RawMongoQueueStore } from '../queue/RawMongoQueueStore.mjs';
export class RawMongoOutboxStore extends RawMongoQueueStore {}
export default RawMongoOutboxStore;
