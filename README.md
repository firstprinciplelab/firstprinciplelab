![First Principle Lab — Research, engineering, and technology](assets/first-principle-lab.svg)

# Research from first principles.<br>Engineer for the real world.

**First Principle Lab** builds frameworks and developer tools from the native capabilities of programming languages. Our research spans software systems, computation, and artificial intelligence.

[Our principles](#our-principles) · [Inside the lab](#inside-the-lab) · [Run the experiment](notes/the-hidden-queue.md) · [Research record](#research-record)

## Our principles

**Start with the fundamentals.** A socket, a stream, or a file can teach us where a system spends time and who owns the work. We want those answers to stay visible as the system grows.

**Take nothing away. Give everything.** We design each building block to work on its own and use the same public interfaces in our frameworks. We hold our frameworks to a standard of zero third-party code dependencies. Developers remain free to choose what goes into theirs.

**Preserve the evidence.** A performance claim needs a baseline, a workload, and a way to repeat the test. We keep negative results because they tell the next engineer which assumptions failed.

## Inside the lab

**Can a system fall behind when it has capacity to spare?**

A worker can finish 100 jobs per second. Two workloads each send 4,800 jobs in a minute. One sends 80 every second. The other starts at 160 per second, then drops to 40 after 20 seconds.

![In a one-second model, steady traffic leaves no backlog. Bursty traffic peaks at 1,200 waiting jobs after 20 seconds and clears at 40 seconds.](assets/backlog.svg)

Both average **80 jobs per second**. Both finish the minute with an empty queue. A dashboard showing only those two numbers would miss **1,200 waiting jobs** at the peak.

[**Run the experiment →**](notes/the-hidden-queue.md) Move the burst to the end of the minute and watch what changes.

## Research record

A result is most useful when another engineer can challenge it. These six questions turn an observation into a test someone else can repeat.

<details>
<summary><strong>Open the research note template</strong></summary>

Copy this into a new note. Keep the original observations when the conclusion changes.

~~~markdown
# Research question

1. What are we trying to explain, and what would disprove our hypothesis?
2. What baseline are we comparing against?
3. Which inputs, environment, and steps reproduce the test?
4. What did we observe, including failures and inconclusive runs?
5. What remains uncertain, and where does the result stop applying?
6. What decision changed, and what would make us revisit it?
~~~

</details>

---

**First Principle Lab** · [MIT license](LICENSE)
