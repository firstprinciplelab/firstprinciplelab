'use strict';

import { EventEmitter } from 'node:events';
import { Readable, Writable } from 'node:stream';

export class InMemoryHttpExchange {
  constructor(options={}) {
    this.request = createRequest(options.request || {});
    this.response = createResponse(options.response || {});
  }
  snapshot(){return Object.freeze({request:{method:this.request.method,url:this.request.url,headers:{...this.request.headers}},response:this.response.snapshot()});}
}

function createRequest(options) {
  const body = options.body == null ? [] : [Buffer.isBuffer(options.body) ? options.body : Buffer.from(typeof options.body === 'string' ? options.body : JSON.stringify(options.body))];
  const request = Readable.from(body);
  request.method = String(options.method || 'GET').toUpperCase();
  request.url = String(options.url || '/');
  request.headers = Object.create(null);
  for (const [key, value] of Object.entries(options.headers || {})) request.headers[String(key).toLowerCase()] = value;
  request.socket = options.socket || { remoteAddress: '127.0.0.1', encrypted: false };
  request.signal = options.signal || null;
  return request;
}

function createResponse(options) {
  const chunks=[];
  const emitter=new EventEmitter();
  const response=new Writable({write(chunk,_encoding,callback){chunks.push(Buffer.from(chunk));callback();}});
  response.statusCode=options.statusCode||200;
  response.headers=Object.create(null);
  response.headersSent=false;
  response.setHeader=(name,value)=>{response.headers[String(name).toLowerCase()]=value;};
  response.getHeader=(name)=>response.headers[String(name).toLowerCase()];
  response.writeHead=(status,headers={})=>{response.statusCode=status;for(const [key,value] of Object.entries(headers))response.setHeader(key,value);response.headersSent=true;return response;};
  response.status=(status)=>{response.statusCode=status;return response;};
  response.type=(value)=>{response.setHeader('content-type',value);return response;};
  response.json=(value)=>{response.setHeader('content-type','application/json; charset=utf-8');response.end(JSON.stringify(value));return response;};
  response.send=(value)=>{response.end(Buffer.isBuffer(value)?value:String(value));return response;};
  response.on=emitter.on.bind(emitter);
  response.once=emitter.once.bind(emitter);
  response.emit=emitter.emit.bind(emitter);
  response.snapshot=()=>Object.freeze({statusCode:response.statusCode,headers:{...response.headers},body:Buffer.concat(chunks).toString('utf8'),bytes:Buffer.concat(chunks).length});
  return response;
}

export default InMemoryHttpExchange;
