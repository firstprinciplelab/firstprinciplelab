import assert from 'node:assert/strict';
import { Readable, Transform } from 'node:stream';
import { createHash } from 'node:crypto';
import { createFaker } from '#faker';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

function jsonlTransform(){ return new Transform({objectMode:true,transform(record,_encoding,callback){callback(null,`${JSON.stringify(record)}\n`);}}); }
function csvTransform(){ let header=true; return new Transform({objectMode:true,transform(record,_encoding,callback){ const row=[record.id,record.sku,record.name,record.price].map((value)=>JSON.stringify(value??'')).join(','); const output=`${header?'id,sku,name,price\n':''}${row}\n`; header=false; callback(null,output); }}); }
function hashingTransform(){ const hash=createHash('sha256'); const transform=new Transform({transform(chunk,_encoding,callback){hash.update(chunk);callback(null,chunk);}}); transform.digest=()=>hash.digest('hex'); return transform; }
async function writeFixture(fs,faker,uri,format){ const source=faker.stream('commerce.product',{count:25,highWaterMark:4,budgetMs:1,maxPerSlice:5}); const encoder=format==='jsonl'?jsonlTransform():csvTransform(); const hasher=hashingTransform(); const result=await fs.write(uri,Readable.from(source).pipe(encoder).pipe(hasher),{contentType:format==='jsonl'?'application/x-ndjson':'text/csv',metadata:{fixture:true,seed:'mama-africa-dev-fixtures',format}}); return {result,sha256:hasher.digest()}; }
export async function run(){
 const fs=createRNFS({audit:{enabled:false},mounts:{memory:{driver:'memory'}}});
 const faker=createFaker({locale:'en',fallbackLocale:'en',seed:'mama-africa-dev-fixtures',mode:'deterministic',stream:{highWaterMark:4,budgetMs:1,maxPerSlice:5}});
 try{
  const jsonl=await writeFixture(fs,faker,'memory://memory/fixtures/products.jsonl','jsonl');
  faker.seed('mama-africa-dev-fixtures');
  const csv=await writeFixture(fs,faker,'memory://memory/fixtures/products.csv','csv');
  const text=await fs.getText('memory://memory/fixtures/products.jsonl',{maxBytes:128*1024});
  assert.equal(text.trim().split('\n').length,25); assert.equal(jsonl.result.hashes.sha256,jsonl.sha256); assert.equal(csv.result.metadata.customMeta.fixture,true);
  const first=text.split('\n')[0];
  faker.seed('mama-africa-dev-fixtures');
  const deterministic=faker.commerce.product();
  assert.equal(JSON.parse(first).name,deterministic.name);
  await fs.remove('memory://memory/fixtures/products.jsonl'); await fs.remove('memory://memory/fixtures/products.csv');
  return {ok:true,seed:'mama-africa-dev-fixtures',records:25,lazy:true,noIntermediateArray:true,jsonlHash:jsonl.sha256,csvHash:csv.sha256,repeatable:true};
 }finally{faker.close();await fs.close();}
}
await runMain(import.meta.url,run);
