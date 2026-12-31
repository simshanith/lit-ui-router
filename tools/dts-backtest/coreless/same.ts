/** Identity, which `any` fails against every other type. */
/* oxlint-disable typescript/no-unnecessary-type-parameters -- the one-use G defers both conditionals, so they compare by identity */
export type Same<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;
/* oxlint-enable typescript/no-unnecessary-type-parameters */
