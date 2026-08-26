'use strict';
export class FakeClusterRedis {constructor(bus){this.bus=bus;}async subscribe(channel,listener){let set=this.bus.get(channel);if(!set)this.bus.set(channel,set=new Set());set.add(listener);this.listener=listener;this.channel=channel;return true;}async unsubscribe(channel){this.bus.get(channel)?.delete(this.listener);return true;}async publish(channel,message){for(const listener of this.bus.get(channel)||[])await listener(message);return (this.bus.get(channel)||new Set()).size;}}
export default FakeClusterRedis;
