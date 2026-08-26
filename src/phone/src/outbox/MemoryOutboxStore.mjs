'use strict';
import { MemoryQueueStore } from '../queue/MemoryQueueStore.mjs';
export class MemoryOutboxStore extends MemoryQueueStore {}
export default MemoryOutboxStore;
