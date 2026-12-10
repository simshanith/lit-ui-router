// The package's only value import of core; #2667 replaces these checks with a core-neutral design.
import { Rejection, TargetState } from '@uirouter/core';

/** Whether a value is a transition `Rejection`. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason, which core and the app type any
export const isRejection = (value: unknown): value is Rejection =>
  value instanceof Rejection;

/** Whether a value is a `TargetState`. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a declared redirect target, one member of a union
export const isTargetState = (value: unknown): value is TargetState =>
  value instanceof TargetState;
