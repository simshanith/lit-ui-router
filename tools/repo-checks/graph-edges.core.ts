// Pure logic for check-graph-edges.ts, which owns the IO.

/** A consumer task that must depend on `<member>#<producerTask>` for every selected member. */
export type EdgeRule = {
  consumer: string;
  producerTask: string;
  /** Why these members. */
  why: string;
};

/** Selected member names whose `<name>#<producerTask>` is absent from `resolved`. */
export function missingEdges(
  members: readonly string[],
  producerTask: string,
  resolved: readonly string[],
): string[] {
  const declared = new Set(resolved);

  return members
    .filter((name) => !declared.has(`${name}#${producerTask}`))
    .sort();
}

/** Error text naming the exact dependsOn lines to add. */
export function formatMissing(
  rule: EdgeRule,
  missing: readonly string[],
): string {
  const lines = missing
    .map((name) => `"${name}#${rule.producerTask}"`)
    .join(', ');

  return `${rule.consumer} does not order on ${lines}: ${rule.why}`;
}

export type CoverageSplitAudit = {
  /** Members with `test:coverage` whose `#test:coverage` is missing from the CI plan. */
  missingCoverage: string[];
  /** Members with `test:coverage` whose plain `#test` also runs in the CI plan. */
  duplicateTest: string[];
};

/** Checks that coverage packages run `#test:coverage` (and not plain `#test`) in CI. */
export function auditCoverageSplit(
  coverageMembers: readonly string[],
  plannedIds: ReadonlySet<string>,
): CoverageSplitAudit {
  const missingCoverage = coverageMembers
    .filter((name) => !plannedIds.has(`${name}#test:coverage`))
    .sort();

  const duplicateTest = coverageMembers
    .filter(
      (name) =>
        plannedIds.has(`${name}#test`) &&
        plannedIds.has(`${name}#test:coverage`),
    )
    .sort();

  return { missingCoverage, duplicateTest };
}
