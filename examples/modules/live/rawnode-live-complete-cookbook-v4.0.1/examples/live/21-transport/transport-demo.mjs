'use strict';
import { LiveClientTransport, liveConnectionPoolSnapshot } from '../../../vendor/app/resources/assets/js/live/transport/LiveClientTransport.js';
class FakeWebSocket { static OPEN=1; constructor(url){this.url=url;this.readyState=0;this.bufferedAmount=0;} addEventListener(){} removeEventListener(){} send(){} close(){this.readyState=3;} }
const first=new LiveClientTransport('ws://localhost:3000/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{session:'a'}});
const second=new LiveClientTransport('ws://localhost:3000/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{session:'a'}});
const isolated=new LiveClientTransport('ws://localhost:3000/ws',{WebSocket:FakeWebSocket,namespace:'/live',auth:{session:'b'}});
process.stdout.write(`${JSON.stringify({shared:first.socket===second.socket,isolated:first.socket!==isolated.socket,pool:liveConnectionPoolSnapshot()},null,2)}
`);
first.close(); second.close(); isolated.close();
