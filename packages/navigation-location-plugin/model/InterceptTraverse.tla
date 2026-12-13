------------------------ MODULE InterceptTraverse ------------------------
\* NavigationLocationService._interceptTraverse (../src/index.ts) against @uirouter/core transitions.
\* Promise: the interceptTraverse handler gets the transition the traversal started (the last of its
\* redirects), runs once that transition has settled, runs at most once, and the watcher always goes.
\* Chains: A runs when Back is pressed; B is the traversal's URL sync; C is an app $state.go() and
\* D an app urlService.sync() matching a state rule in the navigate -> currententrychange window.
EXTENDS Naturals

CONSTANTS
  AtomicRedirect,          \* TRUE: core's catch runs before settle's catch
  ARedirects,              \* TRUE: in-flight chain A may redirect
  AppGoInWindow,           \* TRUE: app calls $state.go() (C1) in navigate->currententrychange window
  SyncInWindow,            \* TRUE: app calls urlService.sync() matching a state rule (D1, source="url") in window
  UrlRuleNonUrlSource,     \* TRUE: traversal URL sync uses otherwise/when (source="unknown")
  MaxRedirects,            \* 1 or 2 redirects per chain (A and B)
  AllowAbort,              \* TRUE: a newer navigation may abort event.signal
  AllowHandlerRerun,       \* TRUE: Firefox #1192 calls intercept handler a second time
  MemoizeSettle,           \* TRUE: settled ??= settle(); FALSE: rerun starts a second settle()
  AdoptMode                \* "any" | "url" | "listener"

Trans == {"A1", "A2", "A3", "B1", "B2", "B3", "C1", "D1"}
None  == "none"

Chain(t) ==
  IF t \in {"A1", "A2", "A3"} THEN "A"
  ELSE IF t \in {"B1", "B2", "B3"} THEN "B"
  ELSE IF t = "C1" THEN "C"
  ELSE "D"

NextHop(t) ==
  CASE t = "A1" -> "A2"
    [] t = "A2" -> "A3"
    [] t = "B1" -> "B2"
    [] t = "B2" -> "B3"
    [] OTHER    -> None

CanRedirectFrom(t) ==
  \/ (t \in {"A1", "B1"} /\ MaxRedirects >= 1)
  \/ (t \in {"A2", "B2"} /\ MaxRedirects >= 2)

Source(t) ==
  CASE t = "B1" -> IF UrlRuleNonUrlSource THEN "unknown" ELSE "url"
    [] t = "D1" -> "url"
    [] t \in {"A2", "A3", "B2", "B3"} -> "redirect"
    [] OTHER    -> "unknown"

VARIABLES
  status,            \* [Trans -> "unborn" | "running" | "redirecting" | "success" | "rejected"]
  phase,             \* "before" | "navigated" | "committed" | "settling" | "done"
  watching,          \* onCreate watcher registered
  tracked,           \* plugin's `transition`
  awaited,           \* primary settle()'s `awaited`
  rerunAwaited,      \* second settle()'s `awaited` when MemoizeSettle=FALSE (else None)
  rerunActive,       \* TRUE if a second unmemoized settle() is running
  rerunCount,        \* how many times the browser invoked the intercept handler (0..2)
  aborted,           \* event.signal.aborted
  abortCleanupDone,  \* the abort listener has run stopWatching
  handlerGot,        \* last transition handed to option handler ("unset" until called)
  handlerRuns        \* how many times option handler was called

vars == <<status, phase, watching, tracked, awaited, rerunAwaited, rerunActive,
          rerunCount, aborted, abortCleanupDone, handlerGot, handlerRuns>>

Settled(t)  == status[t] \in {"success", "rejected"}
Observed(t) == Settled(t) \/ status[t] = "redirecting"

\* onCreate callback. `inListener` is TRUE only during EntryChange's synchronous _listener call.
Track(created, inListener) ==
  IF watching /\
     (IF tracked = None
      THEN CASE AdoptMode = "any"      -> TRUE
             [] AdoptMode = "url"      -> Source(created) = "url"
             [] AdoptMode = "listener" -> inListener
      ELSE Chain(created) = Chain(tracked))
  THEN created ELSE tracked

Init ==
  /\ status = [t \in Trans |-> IF t = "A1" THEN "running" ELSE "unborn"]
  /\ phase = "before"
  /\ watching = FALSE
  /\ tracked = None
  /\ awaited = None
  /\ rerunAwaited = None
  /\ rerunActive = FALSE
  /\ rerunCount = 0
  /\ aborted = FALSE
  /\ abortCleanupDone = FALSE
  /\ handlerGot = "unset"
  /\ handlerRuns = 0

\* navigate event (traverse): _interceptTraverse registers onCreate and intercepts.
Navigate ==
  /\ phase = "before"
  /\ phase' = "navigated"
  /\ watching' = TRUE
  /\ UNCHANGED <<status, tracked, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

\* App calls $state.go() in the navigate->currententrychange window.
AppGo ==
  /\ AppGoInWindow
  /\ phase = "navigated" /\ ~aborted
  /\ status["C1"] = "unborn"
  /\ status' = [status EXCEPT !["C1"] = "running"]
  /\ tracked' = Track("C1", FALSE)
  /\ UNCHANGED <<phase, watching, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

\* App's own urlService.sync() matches a state rule in the navigate->currententrychange window.
WindowSync ==
  /\ SyncInWindow
  /\ phase = "navigated" /\ ~aborted
  /\ status["D1"] = "unborn"
  /\ status' = [status EXCEPT !["D1"] = "running"]
  /\ tracked' = Track("D1", FALSE)
  /\ UNCHANGED <<phase, watching, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

\* currententrychange -> _listener -> urlService.sync() creates B1.
\* Only runs if the traversal was not aborted before commit.
EntryChange ==
  /\ phase = "navigated" /\ ~aborted
  /\ phase' = "committed"
  /\ status' = [status EXCEPT !["B1"] = "running"]
  /\ tracked' = Track("B1", TRUE)
  /\ UNCHANGED <<watching, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

\* First invocation of intercept handler -> settle() starts.
\* If tracked = None (or aborted), loop exits synchronously in the same turn!
HandlerStart ==
  /\ phase = "committed" /\ rerunCount = 0
  /\ rerunCount' = 1
  /\ IF tracked = None \/ aborted
     THEN /\ phase' = "done"
          /\ watching' = FALSE
          /\ awaited' = None
          /\ IF ~aborted
             THEN /\ handlerGot' = tracked
                  /\ handlerRuns' = handlerRuns + 1
             ELSE UNCHANGED <<handlerGot, handlerRuns>>
     ELSE /\ phase' = "settling"
          /\ awaited' = tracked
          /\ UNCHANGED <<watching, handlerGot, handlerRuns>>
  /\ UNCHANGED <<status, tracked, rerunAwaited, rerunActive, aborted, abortCleanupDone>>

\* Firefox #1192: browser invokes the intercept handler a second time while settling.
HandlerRerun ==
  /\ AllowHandlerRerun
  /\ rerunCount = 1
  /\ phase = "settling" /\ ~aborted
  /\ rerunCount' = 2
  /\ IF MemoizeSettle
     THEN UNCHANGED <<rerunAwaited, rerunActive, watching, handlerGot, handlerRuns>>
     ELSE /\ rerunAwaited' = tracked
          /\ rerunActive' = TRUE
          /\ UNCHANGED <<watching, handlerGot, handlerRuns>>
  /\ UNCHANGED <<status, phase, tracked, awaited, aborted, abortCleanupDone>>

\* Newer navigation aborts event.signal at any point after Navigate.
AbortTraversal ==
  /\ AllowAbort
  /\ phase \in {"navigated", "committed", "settling"}
  /\ ~aborted
  /\ aborted' = TRUE
  /\ UNCHANGED <<status, phase, watching, tracked, awaited, rerunAwaited, rerunActive,
                 rerunCount, abortCleanupDone, handlerGot, handlerRuns>>

\* The abort listener runs stopWatching in the same task as AbortTraversal; a separate step over-approximates it.
AbortCleanup ==
  /\ aborted /\ ~abortCleanupDone
  /\ abortCleanupDone' = TRUE
  /\ watching' = FALSE
  /\ UNCHANGED <<status, phase, tracked, awaited, rerunAwaited, rerunActive,
                 rerunCount, aborted, handlerGot, handlerRuns>>

Superseded(t) == Chain(t) \in {"A", "C", "D"} /\ status["B1"] # "unborn"

Redirect(t) ==
  /\ CanRedirectFrom(t)
  /\ status[t] = "running" /\ ~Superseded(t)
  /\ (Chain(t) = "A" => ARedirects)
  /\ IF AtomicRedirect
     THEN /\ status' = [status EXCEPT ![t] = "rejected", ![NextHop(t)] = "running"]
          /\ tracked' = Track(NextHop(t), FALSE)
     ELSE /\ status' = [status EXCEPT ![t] = "redirecting"]
          /\ UNCHANGED tracked
  /\ UNCHANGED <<phase, watching, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

RedirectCreate(t) ==
  /\ status[t] = "redirecting"
  /\ status' = [status EXCEPT ![t] = "rejected", ![NextHop(t)] = "running"]
  /\ tracked' = Track(NextHop(t), FALSE)
  /\ UNCHANGED <<phase, watching, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

Succeed(t) ==
  /\ status[t] = "running" /\ ~Superseded(t)
  /\ status' = [status EXCEPT ![t] = "success"]
  /\ UNCHANGED <<phase, watching, tracked, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

Supersede(t) ==
  /\ status[t] = "running" /\ Superseded(t)
  /\ status' = [status EXCEPT ![t] = "rejected"]
  /\ UNCHANGED <<phase, watching, tracked, awaited, rerunAwaited, rerunActive, rerunCount,
                 aborted, abortCleanupDone, handlerGot, handlerRuns>>

\* One iteration of primary settle() after Promise.race([awaited.promise.catch(...), aborted]).
\* Checking loop exit, stopWatching(), and calling handler(tracked) are ONE synchronous turn!
LoopStep ==
  /\ phase = "settling" /\ awaited # None /\ (Observed(awaited) \/ aborted)
  /\ IF aborted \/ awaited = tracked
     THEN /\ phase' = "done"
          /\ awaited' = None
          /\ watching' = FALSE
          /\ IF ~aborted
             THEN /\ handlerGot' = tracked
                  /\ handlerRuns' = handlerRuns + 1
             ELSE UNCHANGED <<handlerGot, handlerRuns>>
     ELSE /\ awaited' = tracked
          /\ UNCHANGED <<phase, watching, handlerGot, handlerRuns>>
  /\ UNCHANGED <<status, tracked, rerunAwaited, rerunActive, rerunCount, aborted, abortCleanupDone>>

\* Unmemoized rerun settle() loop step (only reachable when MemoizeSettle = FALSE).
RerunLoopStep ==
  /\ rerunActive /\ rerunAwaited # None /\ (Observed(rerunAwaited) \/ aborted)
  /\ IF aborted \/ rerunAwaited = tracked
     THEN /\ rerunActive' = FALSE
          /\ rerunAwaited' = None
          /\ watching' = FALSE
          /\ IF ~aborted
             THEN /\ handlerGot' = tracked
                  /\ handlerRuns' = handlerRuns + 1
             ELSE UNCHANGED <<handlerGot, handlerRuns>>
     ELSE /\ rerunAwaited' = tracked
          /\ UNCHANGED <<rerunActive, watching, handlerGot, handlerRuns>>
  /\ UNCHANGED <<status, phase, tracked, awaited, rerunCount, aborted, abortCleanupDone>>

Next ==
  \/ Navigate \/ AppGo \/ WindowSync \/ EntryChange \/ HandlerStart \/ HandlerRerun
  \/ AbortTraversal \/ AbortCleanup \/ LoopStep \/ RerunLoopStep
  \/ \E t \in Trans : Redirect(t) \/ RedirectCreate(t) \/ Succeed(t) \/ Supersede(t)

\* Steps the browser and core always take once enabled; Redirect, reruns and aborts stay optional.
Fairness ==
  /\ WF_vars(EntryChange) /\ WF_vars(HandlerStart) /\ WF_vars(AbortCleanup)
  /\ WF_vars(LoopStep) /\ WF_vars(RerunLoopStep)
  /\ \A t \in Trans : WF_vars(RedirectCreate(t)) /\ WF_vars(Succeed(t)) /\ WF_vars(Supersede(t))

Spec == Init /\ [][Next]_vars /\ Fairness

TypeOK ==
  /\ status \in [Trans -> {"unborn", "running", "redirecting", "success", "rejected"}]
  /\ phase \in {"before", "navigated", "committed", "settling", "done"}
  /\ watching \in BOOLEAN
  /\ tracked \in Trans \cup {None}
  /\ awaited \in Trans \cup {None}
  /\ rerunAwaited \in Trans \cup {None}
  /\ rerunActive \in BOOLEAN
  /\ rerunCount \in 0..2
  /\ aborted \in BOOLEAN
  /\ abortCleanupDone \in BOOLEAN
  /\ handlerGot \in Trans \cup {None, "unset"}
  /\ handlerRuns \in 0..2

\* 1. Handler receives chain B's last transition: the redirect after it was never created.
HandlerGetsTraversal ==
  handlerGot # "unset" =>
    /\ handlerGot # None
    /\ Chain(handlerGot) = "B"
    /\ (NextHop(handlerGot) = None \/ status[NextHop(handlerGot)] = "unborn")

\* 2. Handler runs only once every B transition has settled.
HandlerAfterSettle ==
  handlerGot # "unset" => \A t \in {"B1", "B2", "B3"} : status[t] \in {"unborn", "success", "rejected"}

\* 3. Handler runs at most once even under Firefox #1192 reruns.
HandlerRunsAtMostOnce == handlerRuns <= 1

\* 4. The onCreate watcher, once registered, is always deregistered.
WatcherAlwaysCleaned == [](watching => <>(~watching))
=============================================================================
