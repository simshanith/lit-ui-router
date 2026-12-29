import type { Manifest } from 'vite';

/** How an app's build loads, for {@link loadPlan}. */
export interface LoadRules {
  /** Dynamic imports every page runs, by the end of their manifest key. */
  readonly boot: readonly string[];
  /** Dynamic imports the devtools flag turns on, by the end of their manifest key. */
  readonly devtools: readonly string[];
  /** Dynamic imports a default visit never runs, by the end of their manifest key. */
  readonly optional: readonly string[];
}

const FUTURE_STATE = '.**';

/** The table's lazy modules: `contacts` for the future state `contacts.**`. */
export const lazyModules = (table: readonly { name: string }[]): string[] =>
  table.flatMap(({ name }) =>
    name.endsWith(FUTURE_STATE) ? [name.slice(0, -FUTURE_STATE.length)] : [],
  );

/**
 * The files each route loads on a cold visit, from a vite manifest: a chunk's static imports and css
 * come with it, and `rules` says when each dynamic import runs. A dynamic import no rule names throws.
 */
export function loadPlan(
  manifest: Manifest,
  modules: readonly string[],
  rules: LoadRules,
): Map<string, Set<string>> {
  const moduleKey = (name: string) => `/app/${name}/states.ts`;

  const matches = (key: string, ends: readonly string[]) =>
    ends.some((end) => key.endsWith(end));

  const chunk = (key: string) => {
    const found = manifest[key];

    if (!found) throw new Error(`${key} is not in the manifest`);

    return found;
  };

  const known = [
    ...rules.boot,
    ...rules.devtools,
    ...rules.optional,
    ...modules.map(moduleKey),
  ];

  const unused = known.filter(
    (end) => !Object.keys(manifest).some((key) => key.endsWith(end)),
  );

  if (unused.length > 0)
    throw new Error(`No chunk ends with ${unused.join(', ')}`);

  /** The chunks that load when `roots` do, following the dynamic imports `runs` accepts. */
  const load = (
    roots: readonly string[],
    runs: readonly string[],
  ): Set<string> => {
    const keys = new Set(roots);

    for (const key of keys) {
      const { imports = [], dynamicImports = [] } = chunk(key);

      const unnamed = dynamicImports.filter((next) => !matches(next, known));

      if (unnamed.length > 0)
        throw new Error(
          `${key} imports ${unnamed.join(', ')}, which no rule names`,
        );

      for (const next of imports) keys.add(next);

      for (const next of dynamicImports)
        if (matches(next, runs)) keys.add(next);
    }

    return keys;
  };

  const files = (keys: Iterable<string>) =>
    new Set(
      [...keys].flatMap((key) => [chunk(key).file, ...(chunk(key).css ?? [])]),
    );

  const entries = Object.keys(manifest).filter((key) => manifest[key]?.isEntry);
  const every = modules.map(moduleKey);
  const shell = files(load(entries, rules.boot));

  const plan = new Map([['shell', shell]]);

  for (const name of modules)
    plan.set(name, files(load(entries, [...rules.boot, moduleKey(name)])));

  plan.set('every module', files(load(entries, [...rules.boot, ...every])));

  // What the devtools add to the shell, less the chunks the two share.
  const withDevtools = files(load(entries, [...rules.boot, ...rules.devtools]));
  plan.set(
    'devtools',
    new Set([...withDevtools].filter((file) => !shell.has(file))),
  );

  return plan;
}
