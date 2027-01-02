# @tools/pullfrog

Keeps [Pullfrog](../../docs/CONTRIBUTING.md#automated-review) runs within the
limits of OpenCode's free models. A cap holds how many reviews run at once and start
in an hour, and a back-off holds runs once the model refuses one with
`FreeUsageLimitError`.

```bash
tools/pullfrog/src/pullfrog-backoff.ts drain --dry-run [--json]
```

That prints the back-off, the room under the cap and what a drain would rerun. Run
it inside a checkout, or set `GH_REPO`, so `gh` knows the repository.

- `gate` runs in the `backoff` job of
  [`pullfrog.yml`](../../.github/workflows/pullfrog.yml). During a back-off, or
  without room under the cap, it sets the `deferred` output, which holds the agent job
  back, and fails the run.
- `drain` runs in [`pullfrog-retry.yml`](../../.github/workflows/pullfrog-retry.yml)
  and reruns the refused and deferred runs that are due. It logs each run it has
  given up on, by age or attempts, until that run leaves the lookback.

## State

Both derive the state from the recent runs of `pullfrog.yml`; nothing is stored.
A run the model served clears the back-off if its agent job started after the
refusal, and so does the daily reset. Refusals of runs that were in flight together
count as one.

During a back-off, a drain reruns one run once the delay is over, and only when no
other is in flight. New requests are held by the cap alone: after the delay, every new
run with room goes ahead until one is refused.

## The cap

- **At once** counts the runs whose gate let them through and whose agent job has not
  ended. Gates that decide together also count the undecided runs that started before
  them, so a burst fills the cap once.
- **An hour** counts agent jobs by when they started, reruns included. A deferred
  attempt starts none, so it costs nothing.

Without a back-off a drain reruns the oldest waiting runs, as many as there is room
for and at most three. It runs after every Pullfrog run and every half hour. A new
request doesn't queue behind the waiting runs: it takes any room it finds.

The cap is for bursts like that of 2 January 2027, when one run was refused with 12 in
flight; `src/burst.test.ts` replays that day's requests. The limit at once does that
work, and the hourly one is loose on purpose. The cap can't prevent a refusal under
light load. On 17 December 2026 one came with one other run in flight and 7 started in
the hour, and on 19 December two came with at most one other in flight and 2 in the
hour. Nor is it a measured limit: on 13 December 12 reviews ran together, and 33 were
served in an hour, without a refusal.

There is no lock, so the cap can be exceeded:

- by one for each gate that reads GitHub's list before the other runs show in it;
- by up to three when a drain reruns refused runs, which skip the gate, while new
  requests are deciding;
- by any number of runs whose gate fails open.

A refusal too fresh to show its annotation doesn't lift the cap, but the back-off
starts only once the annotation shows. Until then, new requests run as the cap allows.

## When a check breaks

The gate fails open and the drain fails closed. If the gate can't read GitHub, or its
job fails or times out in checkout, setup or install, the agent runs anyway; the run
then ends red even when the review succeeds. A cancelled run, and a `backoff` job
that GitHub never starts, do not reach the agent. A run GitHub marks `cancelled`,
which a job timeout can cause, is never retried. If the drain can't read everything
it needs, it fails and reruns nothing, since a missing refusal would look like a clear
back-off. A failed agent job with no error annotation counts as unreadable for five
minutes, and after that as a failure that says nothing about the limit. A failed
`backoff` job with none counts as a deferral.

A job GitHub lists without any data, as it does while creating one, is unreadable until
five minutes after its run ended. After that it is left out: it starts and clears no
back-off, and its run is judged by the jobs that do show. A failed run that hides its
`backoff` job but shows a skipped agent job was deferred, and is rerun. One that hides
both is not, unless an earlier attempt shows a refusal or a deferral. The gate carries on past an unreadable job
and applies the cap.

## What counts as a refusal

An error annotation on the failed agent job that starts with the Pullfrog action's
`action failed:` and names `FreeUsageLimitError`. Text in the log doesn't count, so
a review that prints this code and then times out is not a refusal.

Two limits come from how the runner makes annotations:

- **A refusal can be forged.** The runner turns any log line that starts with an
  `::error::` command into an annotation, and Pullfrog logs git output unmodified. So text in a
  reviewed PR, such as a commit message or a file, can look like a refusal when that
  run also fails. It buys a delay of up to four hours for other runs, cleared by the
  next served run or the reset, and reruns of its own run, up to 12 attempts or 30 hours.
- **A refusal can be hidden.** The runner keeps ten error annotations per step. After ten
  earlier ones, a real refusal is lost and the run reads as failed for another reason.

## API use

A check costs one REST request for each 100 runs in the lookback, one GraphQL request
for each 100 of those that weren't served, or that ended since the reset or in the
last hour, and one for each 100 failed jobs, each worth one or two points. That came
to four on the real runs of 20 December. A rerun costs one more REST request.
`GITHUB_TOKEN` gets 1,000 REST requests and 1,000 GraphQL points an hour per repository.
Simulating that day's 68 requests with the model refusing from 03:36 until midnight, the
busiest hour, after the reset, took 94 REST requests and 78 points.
That simulation predates the cap, whose reruns and wider reads are not in it.

## Constants

The reset time, the delays, the cap and the limits are the constants at the top of
[`src/backoff.ts`](src/backoff.ts).
