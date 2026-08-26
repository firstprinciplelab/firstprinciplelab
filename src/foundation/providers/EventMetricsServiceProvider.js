import { EventMetrics } from "#events";

export class EventMetricsServiceProvider {
    static priority = 3;
    static dependencies = ["app"];

    register() {
        this.app.singleton("event.metrics", () => new EventMetrics());
    }
}
