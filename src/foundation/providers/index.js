import { AuthServiceProvider } from "./AuthServiceProvider.js";
import { EventServiceProvider } from "./EventServiceProvider.js";
import { RedisServiceProvider } from "./RedisServiceProvider.js";
import { WebSocketServiceProvider } from "./WebSocketServiceProvider.js";
import { TcpServiceProvider } from "./TcpServiceProvider.js";
import { UdpServiceProvider } from "./UdpServiceProvider.js";
import { LoggerServiceProvider } from "./LoggerServiceProvider.js";
import { ConsoleServiceProvider } from "./ConsoleServiceProvider.js";
import { HttpServiceProvider } from "./HttpServiceProvider.js";
import MiddlewareServiceProvider from './MiddlewareServiceProvider.js';
import { MongoServiceProvider } from "./MongoServiceProvider.js";
import PMServiceProvider from './PMServiceProvider.js';
import PaymentServiceProvider from './PaymentServiceProvider.js';
import { BSONServiceProvider, BsonServiceProvider } from './BSONServiceProvider.js';
import UnifiedServerServiceProvider from './UnifiedServerServiceProvider.js';
import AxiosServiceProvider from './AxiosServiceProvider.js';

//import PhoneServiceProvider  from './PhoneServiceProvider.js';
// import { MigrationsServiceProvider } from "./MigrationsServiceProvider.js";
// import { CommandServiceProvider } from "./CommandServiceProvider.js";
import { CacheServiceProvider } from "./CacheServiceProvider.js";
import { ViewServiceProvider } from "./ViewServiceProvider.js";
import { RouteServiceProvider } from "./RouteServiceProvider.js";
import { ConfigServiceProvider } from "./ConfigServiceProvider.js";
import { DotenvServiceProvider } from "./DotenvServiceProvider.js";
import { HashServiceProvider } from "./HashServiceProvider.js";
import { JwtServiceProvider } from "./JwtServiceProvider.js";   
import { SessionServiceProvider } from "./SessionServiceProvider.js";
import TestServiceProvider, { RawNodeTestServiceProvider } from "./TestServiceProvider.js";
import { ValidatorServiceProvider } from "./ValidatorServiceProvider.js"; // 👈 Import ValidatorServiceProvider
import { EventMetricsServiceProvider} from "./EventMetricsServiceProvider.js";

export {
    AuthServiceProvider,
    EventServiceProvider,
    RedisServiceProvider,
    WebSocketServiceProvider,
    TcpServiceProvider,
    UdpServiceProvider,
    LoggerServiceProvider,
    ConsoleServiceProvider,
    HttpServiceProvider,
    MiddlewareServiceProvider,
    MongoServiceProvider,
   // BSONServiceProvider,
    BsonServiceProvider,
    // MigrationsServiceProvider,
    // CommandServiceProvider,
    
    CacheServiceProvider,
    ViewServiceProvider,
    RouteServiceProvider,
    ConfigServiceProvider,
    DotenvServiceProvider,
    HashServiceProvider,
    JwtServiceProvider,
    SessionServiceProvider,
    TestServiceProvider,
    RawNodeTestServiceProvider,
    EventMetricsServiceProvider ,
    UnifiedServerServiceProvider,
ValidatorServiceProvider, // 👈 Export ValidatorServiceProvider,
   // PMServiceProvider,
    //PhoneServiceProvider,
    //PaymentServiceProvider,
    BSONServiceProvider,
    AxiosServiceProvider
};


export default {
    AuthServiceProvider,
    EventServiceProvider,
    RedisServiceProvider,
    WebSocketServiceProvider,
    TcpServiceProvider,
    UdpServiceProvider,
    LoggerServiceProvider,
    ConsoleServiceProvider,
    HttpServiceProvider,
    MiddlewareServiceProvider,
    MongoServiceProvider,
    //BSONServiceProvider,
    //BsonServiceProvider,
    // MigrationsServiceProvider,
    // CommandServiceProvider,
    CacheServiceProvider,
    ViewServiceProvider,
    RouteServiceProvider,
    ConfigServiceProvider,
    DotenvServiceProvider,
    HashServiceProvider,
    JwtServiceProvider,
    SessionServiceProvider,
    TestServiceProvider,
    RawNodeTestServiceProvider,
    EventMetricsServiceProvider,
    UnifiedServerServiceProvider,
    ValidatorServiceProvider, // 👈 Export ValidatorServiceProvider,
    PMServiceProvider,
    //PhoneServiceProvider,
    PaymentServiceProvider,
    BSONServiceProvider,
    AxiosServiceProvider
};
export { SecurityServiceProvider } from './SecurityServiceProvider.js';
export { default as MonitorServiceProvider } from './MonitorServiceProvider.js';
export { default as MicroserviceServiceProvider } from './MicroserviceServiceProvider.js';
