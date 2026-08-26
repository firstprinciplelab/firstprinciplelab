export declare function runCli(argv?: string[]): Promise<number>;
export declare class TcpDoctorCommand { static signature: string; handle(args?: Record<string, unknown>, options?: Record<string, unknown>): Promise<any>; }
export declare class TcpRoutesCommand extends TcpDoctorCommand {}
export declare class TcpEventsCommand extends TcpDoctorCommand {}
export declare class TcpConnectionsCommand extends TcpDoctorCommand {}
export declare class TcpBenchCommand extends TcpDoctorCommand {}
export declare class TcpProtocolCommand extends TcpDoctorCommand {}
export declare class MakeTcpControllerCommand extends TcpDoctorCommand {}
export declare class MakeTcpHandlerCommand extends TcpDoctorCommand {}
export declare class MakeTcpMiddlewareCommand extends TcpDoctorCommand {}
export declare class MakeTcpPolicyCommand extends TcpDoctorCommand {}
export declare const COMMANDS: Readonly<Record<string, new (...args: any[]) => any>>;
