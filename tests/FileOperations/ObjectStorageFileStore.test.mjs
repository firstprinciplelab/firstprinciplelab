import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable, Writable } from 'node:stream';
import ObjectStorageFileStore from '../../app/Files/Storage/ObjectStorageFileStore.js';

class MemoryObjectAdapter {
  constructor(){ this.objects=new Map(); }
  async createWrite(key){ const chunks=[]; const stream=new Writable({write(chunk,_encoding,callback){chunks.push(Buffer.from(chunk));callback();}}); return {stream,result(){const buffer=Buffer.concat(chunks);return{buffer,bytes:buffer.length,sha256:createHash('sha256').update(buffer).digest('hex')}}}; }
  async commitWrite(key,handle){ const result=handle.result(); this.objects.set(key,result.buffer); return result; }
  async openRead(key){ const value=this.objects.get(key); return value?Readable.from(Buffer.from(value)):null; }
  async copy(source,target){ this.objects.set(target,Buffer.from(this.objects.get(source))); }
  async delete(key){ return this.objects.delete(key); }
  async stat(key){ const value=this.objects.get(key); if(!value)throw new Error('missing'); return{key,bytes:value.length}; }
  async list(prefix){ return [...this.objects.keys()].filter((key)=>key.startsWith(prefix)).map((key)=>({key})); }
  async capacity(){ return{available:true,driver:'object',totalBytes:1000,freeBytes:900,usedBytes:100}; }
  async probe(){ return{available:true,writable:true,readable:true,driver:'object'}; }
}

test('object file store preserves quarantine, promotion, listing, and streaming contracts', async () => {
  const store=new ObjectStorageFileStore(new MemoryObjectAdapter(),{namespace:'files',quarantineNamespace:'quarantine'});
  const handle=await store.beginQuarantineWrite('v1');handle.stream.end(Buffer.from('object bytes'));await new Promise((resolve)=>handle.stream.once('finish',resolve));const committed=await store.commitQuarantine(handle);await store.promote(committed.quarantineKey,'asset/v1.bin');let body='';for await(const chunk of await store.openRead('asset/v1.bin'))body+=chunk.toString();assert.equal(body,'object bytes');assert.deepEqual(await store.listKeys(),['asset/v1.bin']);
});
