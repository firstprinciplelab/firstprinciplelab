export * from './EditorInstallCommand.js';
export * from './EditorDoctorCommand.js';
export * from './MakeEditorExtensionCommand.js';
import {EditorInstallCommand} from './EditorInstallCommand.js';
import {EditorDoctorCommand} from './EditorDoctorCommand.js';
import {MakeEditorExtensionCommand} from './MakeEditorExtensionCommand.js';
export const editorEnterpriseCommands=Object.freeze([EditorInstallCommand,EditorDoctorCommand,MakeEditorExtensionCommand]);
export function registerEditorEnterpriseCommands(registrar){for(const Command of editorEnterpriseCommands){if(typeof registrar?.command==='function')registrar.command(Command.command,Command);else if(typeof registrar?.register==='function')registrar.register(Command);else if(typeof registrar?.add==='function')registrar.add(Command);else throw new TypeError('Console registrar does not support command(), register(), or add().');}return registrar;}
