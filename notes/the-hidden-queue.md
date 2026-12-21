[← First Principle Lab](../README.md)

# The queue hidden by an average

Run the same worker twice. Give it the same number of jobs each time. In both runs, the queue is empty after a minute. How much work was waiting halfway through?

The JavaScript below simulates one minute in 60 steps. It runs in a browser console or Node.js without packages, network access, or a minute of waiting.

![The steady stream has zero backlog. The burst reaches 1,200 waiting jobs at second 20 and drains by second 40.](../assets/backlog.svg)

## Define the clock

Start empty. At the beginning of each second, add the arriving jobs. Complete up to 100 jobs, then count the jobs still waiting. Unused capacity expires at the end of the second. Each job takes the same amount of work.

| Workload | Seconds 1–20 | Seconds 21–60 | Total arrivals |
| --- | ---: | ---: | ---: |
| Steady | 80 per second | 80 per second | 4,800 |
| Burst | 160 per second | 40 per second | 4,800 |

## Run the model

The function returns every end-of-second count, including the initial zero at index 0. The table shows selected checkpoints.

```js
{
  function simulate(arrivals, capacity = 100) {
    const waiting = [0]
    for (const jobs of arrivals) {
      const previous = waiting[waiting.length - 1]
      waiting.push(Math.max(0, previous + jobs - capacity))
    }
    return waiting
  }

  const steady = Array(60).fill(80)
  const burst = Array(60).fill(40).fill(160, 0, 20)

  const rows = [steady, burst].map((arrivals, index) => {
    const waiting = simulate(arrivals)
    return {
      workload: index === 0 ? "Steady" : "Burst",
      total: arrivals.reduce((sum, jobs) => sum + jobs, 0),
      peak: Math.max(...waiting),
      at20s: waiting[20],
      at30s: waiting[30],
      at40s: waiting[40],
      at60s: waiting[60]
    }
  })
  console.table(rows)
}
```

## Check the result

| Workload | Total | Peak | 20 s | 30 s | 40 s | 60 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Steady | 4,800 | 0 | 0 | 0 | 0 | 0 |
| Burst | 4,800 | 1,200 | 1,200 | 600 | 0 | 0 |

For the first 20 seconds of the burst, 60 more jobs arrive each second than the worker can finish. The queue grows to **20 × 60 = 1,200**. Once arrivals drop to 40 per second, the worker clears 60 waiting jobs per second. Recovery takes another 20 seconds.

## Change one thing

Move the burst to the end of the minute. Replace the line that defines `burst` with the following line and run the block again.

```js
const burst = Array(60).fill(40).fill(160, 40, 60)
```

Total arrivals and peak backlog stay the same. This time **1,200 jobs are still waiting at the end of the minute**. The worker cannot save unused capacity from the first 40 seconds for the last 20.

## What to measure in a real system

Record peak queue depth and the age of the oldest waiting job alongside throughput. Check how long the queue takes to drain after a burst. If the queue has a size limit, count rejected work too.

The model assumes an unlimited queue and identical jobs. It leaves out retries, concurrency, variable service times, and waiting within each one-second interval. It explains a measurement blind spot. Predicting latency for a particular service requires observations from that service.

[Return to the lab](../README.md) · [Open the research record](../README.md#research-record)
