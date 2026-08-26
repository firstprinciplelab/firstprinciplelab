export class BsonServiceProvider { static dependencies: string[]; static priority: number; constructor(app: any); register(): void; boot(): Promise<void>; teardown(): Promise<void>; }
export default BsonServiceProvider;
