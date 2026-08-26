'use strict';

import TcpClientRoutesCommand from './TcpClientRoutesCommand.js';
import UdpClientRoutesCommand from './UdpClientRoutesCommand.js';
import ProtocolClientRouteDoctorCommand from './ProtocolClientRouteDoctorCommand.js';

export function registerProtocolClientRouteCommands(registry) {
  const commands = [TcpClientRoutesCommand, UdpClientRoutesCommand, ProtocolClientRouteDoctorCommand];
  for (const Command of commands) {
    if (typeof registry?.register === 'function') registry.register(Command);
    else if (typeof registry?.add === 'function') registry.add(Command.command || Command.signature, Command);
  }
  return commands;
}

export default registerProtocolClientRouteCommands;
