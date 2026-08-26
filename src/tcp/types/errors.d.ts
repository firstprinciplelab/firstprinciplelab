export declare class TcpError extends Error { code: string; phase?: string; connectionId?: string; event?: string; route?: string; retryable: boolean; delivery?: 'not_admitted' | 'ambiguous' | 'delivered' | string; meta?: Record<string, unknown>; toJSON(): Record<string, unknown>; }
export declare class TcpConfigurationError extends TcpError {}
export declare class TcpStateError extends TcpError {}
export declare class TcpAdmissionError extends TcpError {}
export declare class TcpProtocolError extends TcpError {}
export declare class TcpCapacityError extends TcpError {}
export declare class TcpTimeoutError extends TcpError {}
export declare class TcpAuthenticationError extends TcpError {}
export declare class TcpAuthorizationError extends TcpError {}
export declare class TcpClusterError extends TcpError {}
export declare class TcpDeliveryError extends TcpError {}
