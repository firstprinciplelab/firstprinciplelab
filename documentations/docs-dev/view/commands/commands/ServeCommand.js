
'use strict';

//src/console/commands/ServeCommand.js

import { Command } from '../Command.js';
import HybridServer from '../../tcp/core/HybridServer.js';

// Helpers
import { handleUpgrade } from '../../websocket/core/handshake.js';
import { WebSocketConnection } from '../../websocket/core/connection.js';

export class ServeCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'serve {port}';
    this.description = 'Serve App (HTTP + WS + TCP + UDP)';
  }

  async handle() {
    const port = this.argument('port') || process.env.PORT || 3000;
    
    if (!this.app.isBooted) await this.app.boot();
    const kernel = this.app.resolve('Kernel');

    // 1. Resolve Services
    const tcpSkin = this.app.container.has('tcp') ? this.app.resolve('tcp') : null;
    const udpApp  = this.app.container.has('udp') ? this.app.resolve('udp') : null; // 👈 NEW
    const wsService = this.app.container.has('ws') ? this.app.resolve('ws') : null;

    // 2. Prepare HTTP Handler
    const httpHandler = async (req, res) => {
        await kernel.handle(req, res);
    };

    // 3. Create Hybrid Server (TCP + HTTP + UDP)
    // The HybridServer will call udpApp.listen(port) internally
    const server = new HybridServer(
        tcpSkin || { onConnection:()=>{}, onData:()=>{}, onDisconnect:()=>{} }, 
        httpHandler,
        udpApp // 👈 Pass UDP App here
    );

    // 4. Attach WebSockets
    if (wsService) {
        server.httpServer.on('upgrade', (req, socket, head) => {
             const extensions = handleUpgrade(req, socket, head, { compress: true });
             if (extensions === null) return;
             const conn = new WebSocketConnection(socket, head, extensions);
             wsService.plug(conn);
        });
        this.info('[WebSocket] Attached');
    }

    // 5. Start All Servers
    server.listen(port, () => {
        this.info(`RawNode Hybrid Server running on port ${port}`);
        this.info(`- HTTP/WebSocket: Ready`);
        if (tcpSkin) this.info(`- Raw TCP: Ready`);
        if (udpApp)  this.info(`- Reliable UDP: Ready (RUDP)`);
        
        this.line('Press Ctrl+C to stop');
    });
  }
}