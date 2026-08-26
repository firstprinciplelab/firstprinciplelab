'use strict';
import { LiveClientComponent } from '#reactive/live';
export default class HybridSearchCompanion extends LiveClientComponent {
  static serverComponent='hybrid-search';
  static serverActions=['search'];
  async mount(){ await super.mount(); this.local={open:false,draft:''}; }
  toggle(){this.local.open=!this.local.open;}
  async commit(){return await this.live.call('search',[this.local.draft]);}
  reconcileServer(serverState){this.serverState=serverState;}
}
