interface LegacyPaymentOptions {
  concurrency?: number;
  cache?: { maxItems?: number; maxBytes?: number; ttl?: number };
  jobQueue?: object;
  providers?: Record<string, object>;
  [key: string]: unknown;
}

interface LegacyPaymentConfiguration {
  stripe?: Record<string, unknown>;
  providers?: Record<string, Record<string, unknown>>;
  [provider: string]: unknown;
}

declare class Payment {
  constructor(config?: LegacyPaymentConfiguration, options?: LegacyPaymentOptions);
  providers: Record<string, object>;
  getProvider<T = object>(providerName: string): T;
  getProviderInstance<T = object>(providerName: string): T;
  driver<T = object>(providerName: string): T;
  processPayment<T = unknown>(providerName: string, data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
  createInvoice<T = unknown>(providerName: string, data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
  billCustomer<T = unknown>(providerName: string, data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
  asyncProcessPayment<T = unknown>(providerName: string, data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
  asyncCreateInvoice<T = unknown>(providerName: string, data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
  asyncBillCustomer<T = unknown>(providerName: string, data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
  getCachedCustomer<T>(customerId: string, fetcher: () => T | Promise<T>, ttl?: number): Promise<T>;
  using(providerName: string): {
    provider: string;
    process<T = unknown>(data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
    invoice<T = unknown>(data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
    customer<T = unknown>(data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
    queued: {
      process<T = unknown>(data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
      invoice<T = unknown>(data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
      customer<T = unknown>(data: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
    };
    raw<T = object>(): T;
  };
  enterprise(config?: Record<string, unknown>, options?: Record<string, unknown>): Promise<import('./index.js').PaymentManager>;
  close(options?: Record<string, unknown>): Promise<void>;
}

export = Payment;
