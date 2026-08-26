# Components

The managed component surface includes progress bars, spinners, tables, boxes, and dashboards.

Progress bars and spinners support `AbortSignal`, idempotent stop/dispose, deterministic non-TTY policies, semantic finish roles, and shared terminal ownership. Tables and boxes use ANSI- and grapheme-aware width calculations. Dashboards use screen diffing and prevent overlapping render cycles.
