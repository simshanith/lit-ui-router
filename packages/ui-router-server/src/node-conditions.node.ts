// A vite plugin `process` read: #node-conditions reaches this file under the `node` condition only.
declare const process: {
  readonly execArgv: readonly string[];
  readonly env: {
    readonly NODE_OPTIONS?: string;
    readonly UI_ROUTER_SERVER_PRERENDER_LOADER?: string;
  };
};

const CONDITIONS_FLAG = /^(?:--conditions|-C)(?:=(.+))?$/;

/**
 * The `--conditions` node runs with, from `execArgv` and `NODE_OPTIONS`.
 *
 * @internal
 */
export const nodeConditions = (
  execArgv: readonly string[] = process.execArgv,
  // oxlint-disable-next-line turbo/no-undeclared-env-vars -- read in the consumer's vite build, never by a turbo task
  nodeOptions: string = process.env.NODE_OPTIONS ?? '',
): string[] => {
  const args = [...execArgv, ...nodeOptions.split(/\s+/)];

  return args.flatMap((arg, index) => {
    const match = CONDITIONS_FLAG.exec(arg);

    if (!match) return [];

    const value = match[1] ?? args[index + 1];

    return value === undefined ? [] : [value];
  });
};

/**
 * The prerender loader the environment switches to. Test scaffolding while
 * both loaders exist, not an option.
 *
 * @internal
 */
export const prerenderLoader = (): string | undefined =>
  // oxlint-disable-next-line turbo/no-undeclared-env-vars -- set by the specs that run on the build loader, never by a turbo task
  process.env.UI_ROUTER_SERVER_PRERENDER_LOADER;
