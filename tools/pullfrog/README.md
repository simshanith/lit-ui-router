# @tools/pullfrog

Backs [Pullfrog](../../docs/CONTRIBUTING.md#automated-review) runs off the daily
limit of OpenCode's free models. Nothing runs pre-emptively: until the model
refuses a run with `FreeUsageLimitError`, every run goes ahead.

```bash
tools/pullfrog/src/pullfrog-backoff.ts drain --dry-run [--json]
```

That prints the current state and what a drain would rerun. Run it inside a
checkout, or set `GH_REPO`, so `gh` knows the repository.

- `gate` runs first in [`pullfrog.yml`](../../.github/workflows/pullfrog.yml) and
  fails the run while a back-off is in force. If the check itself breaks, the run
  goes ahead.
- `drain` runs in [`pullfrog-retry.yml`](../../.github/workflows/pullfrog-retry.yml)
  and reruns the refused and deferred runs that are due.

Both derive the state from the recent runs of `pullfrog.yml`; nothing is stored.
A run the model served clears the back-off, and so does the daily reset. Refusals
of runs that were in flight together count as one. During a back-off, a drain
sends one run, and only when no other is in flight. A refusal is recognised by the
Pullfrog action's own error line in the failed log.

The reset time, the delays and the limits are the constants at the top of
[`src/backoff.ts`](src/backoff.ts).
