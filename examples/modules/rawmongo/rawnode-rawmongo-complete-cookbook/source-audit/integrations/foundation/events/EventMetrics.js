export class EventMetrics {
    constructor() {
        this.stats = new Map();
    }

    record(event, duration, error = null) {
        const rec = this.stats.get(event) || {
            count: 0,
            failures: 0,
            totalTime: 0,
        };

        rec.count++;
        rec.totalTime += duration;
        if (error) rec.failures++;

        this.stats.set(event, rec);
    }

    snapshot() {
        return Object.fromEntries(this.stats);
    }
}
