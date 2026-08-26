'use strict';
import { LiveStreamController } from '#rawnode-live/browser';
import { FakeDocument, append } from '#cookbook-tests/fake-dom.js';
const document=new FakeDocument(); const list=append(document,document.createElement('ul')); list.setAttribute('data-rn-live-stream','tasks');
const streams=new LiveStreamController({maxOperations:20,maxHtmlBytes:4096}); streams.register('tasks',list,{keyAttribute:'data-rn-stream-key'});
await streams.apply({stream:'tasks',operations:[{op:'append',key:'1',html:'<li data-rn-stream-key="1">One</li>'},{op:'prepend',key:'0',html:'<li data-rn-stream-key="0">Zero</li>'}]});
process.stdout.write(`${JSON.stringify(streams.snapshot(),null,2)}
`); streams.close();
