# Production operations

## Startup

1. Build immutable configuration.
2. Attach an `error` listener where application policy requires it.
3. Call `connectAsync()`.
4. Expose readiness only after the client reports ready.
5. Optionally run the doctor during deployment validation.

## Shutdown

```js
process.once('SIGTERM', async () => {
  try {
    await redis.close({ drain: true, timeoutMs: 15_000 });
    process.exitCode = 0;
  } catch (error) {
    redis.disconnect();
    process.exitCode = 1;
  }
});
```

## Alerting signals

Alert on sustained or rapidly increasing:

- `command_errors_total`
- `timeouts_total`
- `late_replies_total`
- `ambiguous_writes_total`
- offline queue bytes/commands
- tombstone count/age
- pool acquisition waiters/timeouts
- reconnects and topology refresh failures
- `MOVED`/`ASK` storms
- Sentinel master-generation churn
- Pub/Sub handler backlog/drops
- Streams pending age and dead-letter rate
- worker queue pressure and respawns

## Capacity controls

Every queue should have a memory or item budget. Production values depend on command size and recovery objectives. A large offline queue can turn a short Redis outage into an application memory outage or a post-recovery write storm.

## Cluster rollout

During resharding, monitor redirects and topology age. Endpoint mapping must translate announced addresses into addresses reachable from the application network. Keep strict full-coverage validation enabled unless the application has an explicit partial-coverage policy.

## Sentinel rollout

Use multiple Sentinels and a quorum appropriate for the deployment. Keep Sentinel and master credentials separate. Validate that each candidate endpoint reports `master` through `ROLE` before enabling automatic failover.
