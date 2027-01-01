#!/usr/bin/env node
// Backtests the published packages' declaration output: typechecks the
// consumer fixtures (and, via skipLibCheck:false, the packages' dist/*.d.ts)
// under each TypeScript version a consumer might use — most importantly the
// oldest supported one — so the repo's own TypeScript can move ahead without
// raising the floor for consumers.
//
// A diagnostic fails the run only if it originates in a fixture file or in a
// dist/*.d.ts of one of the packages under test; diagnostics from third-party
// declarations (lit, mobx, @uirouter/core, lib.dom, …) are counted and
// reported but tolerated, matching what a consumer with skipLibCheck:true
// would experience while still fully checking OUR declarations.
//
// Legs through 6.x drive the classic `ts.createProgram` API. TypeScript 7
// dropped that API, so its legs drive the native compiler: 7.0 through
// `typescript/unstable/sync`, 7.1 (the repo's own `typescript`) through its
// successor `typescript/sync`.

import { spawn } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFileSystemLayer } from 'typescript/fs';

// The classic (6.x-and-earlier) compiler API. Every API leg is a `typescript`
// aliased to a fixed version, all sharing this surface, so one namespace types
// them all. The native legs (checkNative) take the types each line ships.
import type * as TS from 'typescript-5.9';
import type {
  Diagnostic as Diagnostic70,
  Program as Program70,
} from 'typescript-7.0/unstable/sync';
import type { RequestFileSystem } from 'typescript/proto';
import type {
  Diagnostic as Diagnostic71,
  Program as Program71,
} from 'typescript/sync';

type ClassicApi = typeof import('typescript-5.9');

// One open native project; its diagnostics are plain objects, not ts.Diagnostic.
type NativeSession = {
  version: string;
  errorCategory: number;
  program: Program70 | Program71 | undefined;
  close(): void;
};

type NativeDiagnostic = Diagnostic70 | Diagnostic71;

const here = dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);

// devDependency aliases, oldest first; every leg is pinned so none tracks the
// repo's own catalog. 6.x is the newest TypeScript with the classic API.
const API_VERSIONS = ['typescript-5.0', 'typescript-5.9', 'typescript-6'];

// 7.0 serves the API under unstable/; 7.1 renamed updateSnapshot and getProject.
async function open70(configPath: string): Promise<NativeSession> {
  const [{ API, DiagnosticCategory }, { version }] = await Promise.all([
    import('typescript-7.0/unstable/sync'),
    import('typescript-7.0'),
  ]);

  const api = new API({ cwd: here });
  const snapshot = api.updateSnapshot({ openProjects: [configPath] });

  return {
    version,
    errorCategory: DiagnosticCategory.Error,
    program: snapshot.getProject(configPath)?.program,
    close: () => {
      snapshot.dispose();
      api.close();
    },
  };
}

async function open71(
  configPath: string,
  fileSystem?: RequestFileSystem,
): Promise<NativeSession> {
  const [{ API, DiagnosticCategory }, { version }] = await Promise.all([
    import('typescript/sync'),
    import('typescript'),
  ]);

  const api = new API({ cwd: here });

  const snapshot = api.createSnapshot({
    openProjects: [configPath],
    fileSystem,
  });

  return {
    version,
    errorCategory: DiagnosticCategory.Error,
    program: snapshot.getConfiguredProject(configPath)?.program,
    close: () => {
      snapshot.dispose();
      api.close();
    },
  };
}

// open71 runs the repo's own `typescript`; open70 keeps the 7.0 line covered.
const NATIVE_LEGS = [
  { name: 'typescript-7.0', open: open70 },
  { name: 'typescript', open: open71 },
] as const;

type NativeOpen = (typeof NATIVE_LEGS)[number]['open'];

const distDir = (dir: string) =>
  resolve(here, '..', '..', 'packages', dir, 'dist') + sep;

// dist dirs whose .d.ts must check clean (pnpm symlinks resolve to these)
const PACKAGE_DIRS = [
  'lit-ui-router',
  'lit-ui-router-effect',
  'lit-ui-router-mobx',
  'lit-ui-router-signals',
  'lit-ui-router-ssr',
  'navigation-location-plugin',
  'ui-router-devtools',
  'ui-router-effect',
  'ui-router-mobx',
  'ui-router-otel',
  'ui-router-registry',
  'ui-router-runtime',
  'ui-router-server',
  'ui-router-signals',
].map(distDir);

const BASE_CONFIG = 'tsconfig.fixture.json';

// The slot an app declares its state data in is global, so each way it is declared is a program too.
const DECLARED_DATA_DIRS = [
  'ui-router-effect',
  'ui-router-mobx',
  'ui-router-server',
  'ui-router-signals',
].map(distDir);

const DECLARED_DATA_PROGRAMS = [
  'undeclared',
  'any',
  'any-optional',
  'object',
  'object-optional',
  'other-member',
].flatMap((dir) => [
  `declared-data/${dir}/tsconfig.fixture.json`,
  `declared-data/${dir}/tsconfig.fixture.exact.json`,
  `declared-data/${dir}/tsconfig.fixture.loose.json`,
]);

// Loads the runtime, whose own declarations fail under exactOptionalPropertyTypes, so it runs with skipLibCheck.
const TO_RUNTIME_PROGRAM =
  'declared-data/to-runtime/tsconfig.fixture.exact.json';

const TO_RUNTIME_DIRS = ['ui-router-runtime', 'ui-router-server'].map(distDir);

// An augmentation is program-wide, so the registered consumer, whose registry
// entry points fill the adapters' RouteTypes, is a program of its own.
const REGISTERED_DIRS = [
  'ui-router-effect',
  'ui-router-mobx',
  'ui-router-registry',
  'ui-router-signals',
].map(distDir);

// An app on ui-router-registry/runtime registers states too, so it is another program.
const REGISTRY_RUNTIME_DIRS = ['ui-router-registry', 'ui-router-runtime'].map(
  distDir,
);

// ui-router-runtime/compat augments the root entry's classes program-wide, so
// the root fixture checks the root surface alone and compat gets its own program.
// So does the root consumer that emits declarations, on the root entry alone.
const COMPAT_DIRS = ['ui-router-runtime'].map(distDir);

// An optional @uirouter/core peer promises declarations that check without it, so
// these packages' consumer is a program whose tsconfig leaves core unresolvable.
const CORELESS_DIRS = [
  'ui-router-devtools',
  'ui-router-effect',
  'ui-router-mobx',
  'ui-router-otel',
  'ui-router-runtime',
  'ui-router-server',
  'ui-router-signals',
].map(distDir);

// Every ui-router-server entry but headless and location, whose declarations name core.
const CORELESS_SERVER_DIRS = ['ui-router-runtime', 'ui-router-server'].map(
  distDir,
);

// lit-ui-router-ssr/register and testing name no core type; the other entries reach core's through their peers.
const CORELESS_SSR_DIRS = [
  'lit-ui-router',
  'lit-ui-router-ssr',
  'ui-router-runtime',
].map(distDir);

const CORELESS_SSR_PENDING_DIRS = [
  ...CORELESS_SSR_DIRS,
  distDir('ui-router-server'),
];

// The other way round: a core app without the optional ui-router-runtime peer.
const RUNTIMELESS_DIRS = ['ui-router-server'].map(distDir);

// Every ui-router-registry entry, whose core types have structural stand-ins. They differ once an app registers
// states, so each case is a program of its own, and with skipLibCheck on one left unresolved would read as `any`.
const CORELESS_REGISTRY_DIRS = [
  ...REGISTERED_DIRS,
  distDir('ui-router-runtime'),
];

const CORELESS_REGISTRY_PROGRAMS = [
  'registry-registered',
  'registry-unregistered',
].flatMap((dir) => [
  `coreless/${dir}/tsconfig.fixture.json`,
  `coreless/${dir}/tsconfig.fixture.nodenext.json`,
  `coreless/${dir}/tsconfig.fixture.skiplib.json`,
  `coreless/${dir}/tsconfig.fixture.skiplib.nodenext.json`,
]);

// lit-ui-router/runtime/types (or runtime/tag-map) redeclares the root entry's tags, so its consumer gets its
// own program, and so does each consumer that loads both tag maps.
const TAG_MAP_DIRS = ['lit-ui-router', 'ui-router-runtime'].map(distDir);

// RouterSignalController types its router by what the program loads.
const SIGNALS_RUNTIME_DIRS = [
  ...TAG_MAP_DIRS,
  ...['lit-ui-router-signals', 'ui-router-signals'].map(distDir),
];

// RouterReactionController does too.
const MOBX_RUNTIME_DIRS = [
  ...TAG_MAP_DIRS,
  ...['lit-ui-router-mobx', 'ui-router-mobx'].map(distDir),
];

const CONTROLLER_CORE_DIRS = [
  'lit-ui-router',
  'lit-ui-router-mobx',
  'lit-ui-router-signals',
  'ui-router-mobx',
  'ui-router-signals',
].map(distDir);

// TypeScript 6 deprecates `moduleResolution: "node"` and 7 removes it, so only the 5.x legs run this.
const NODE10_CONFIG = 'node10/tsconfig.fixture.json';

const tagMapConfigs = (dirs: string[]) =>
  dirs.flatMap((dir) => [
    `tag-map/${dir}/tsconfig.fixture.json`,
    `tag-map/${dir}/tsconfig.fixture.nodenext.json`,
  ]);

const TAG_MAP_PROGRAMS = tagMapConfigs([
  'runtime',
  'conflict',
  'root-first',
  'runtime-first',
  'types',
  'types-both-names',
  'types-conflict',
  'types-root-first',
  'types-runtime-first',
  'registered',
]);

// No lit-ui-router-ssr entry declares tag types, so each consumer that loads it gets them, or
// not, from its own router. The runtime ones with a tag map also run with skipLibCheck on.
const SSR_TAG_MAP_DIRS = ['lit-ui-router', 'lit-ui-router-ssr'].map(distDir);

const SSR_RUNTIME_DIRS = [...SSR_TAG_MAP_DIRS, distDir('ui-router-runtime')];

const SSR_CORE_PROGRAMS = [
  'ssr-core-root',
  'ssr-core-pure',
  'ssr-core-pure-typed',
  'ssr-narrowed',
].flatMap((dir) => [
  `tag-map/${dir}/tsconfig.fixture.json`,
  `tag-map/${dir}/tsconfig.fixture.nodenext.json`,
]);

const SSR_RUNTIME_PROGRAMS = [
  ...['ssr-tag-map-first', 'ssr-register-first'].flatMap((dir) => [
    `tag-map/${dir}/tsconfig.fixture.json`,
    `tag-map/${dir}/tsconfig.fixture.nodenext.json`,
    `tag-map/${dir}/tsconfig.fixture.skiplib.json`,
    `tag-map/${dir}/tsconfig.fixture.skiplib.nodenext.json`,
  ]),
  ...['ssr-no-tag-map', 'ssr', 'ssr-mixed'].flatMap((dir) => [
    `tag-map/${dir}/tsconfig.fixture.json`,
    `tag-map/${dir}/tsconfig.fixture.nodenext.json`,
  ]),
];

// Loads no package: it proves every leg collects declaration-emit errors.
const EMIT_PROGRAMS = [
  'emit/tsconfig.fixture.json',
  'emit/tsconfig.fixture.nodenext.json',
];

// lit-ui-router/view types UiView's router by what the program loads, so each
// router's consumer is a program of its own, and so is one that mixes the two.
const VIEW_PROGRAMS: [config: string, dirs: string[]][] = [
  ['view/root/tsconfig.fixture.json', [distDir('lit-ui-router')]],
  ['view/root/tsconfig.fixture.nodenext.json', [distDir('lit-ui-router')]],
  ['view/runtime/tsconfig.fixture.json', TAG_MAP_DIRS],
  ['view/runtime/tsconfig.fixture.nodenext.json', TAG_MAP_DIRS],
  ['view/mixed/tsconfig.fixture.json', TAG_MAP_DIRS],
  ['view/mixed/tsconfig.fixture.nodenext.json', TAG_MAP_DIRS],
];

// `UIRouterAppTypes` is global, so each way an app declares it, or doesn't, is a program of its own.
const APP_DATA_DIRS = ['ui-router-runtime'].map(distDir);

const APP_DATA_PROGRAMS = [
  ...[
    'undeclared',
    'any',
    'any-optional',
    'object',
    'object-optional',
    'other-member',
  ].flatMap((dir) => [
    `app-data/${dir}/tsconfig.fixture.json`,
    `app-data/${dir}/tsconfig.fixture.exact.json`,
    `app-data/${dir}/tsconfig.fixture.loose.json`,
  ]),
  'app-data/undeclared-emit/tsconfig.fixture.json',
  'app-data/undeclared-emit/tsconfig.fixture.nodenext.json',
];

// A user's inferred snapshot has to be nameable in the declarations they emit, registered or not.
const REGISTRY_EMIT_DIRS = ['ui-router-registry'].map(distDir);

const REGISTRY_EMIT_PROGRAMS = [
  'unregistered',
  'registered',
  'registered-spread',
].flatMap((dir) => [
  `registry-emit/${dir}/tsconfig.fixture.json`,
  `registry-emit/${dir}/tsconfig.fixture.nodenext.json`,
]);

// A spread of an `effectResolve` literal has to be nameable too, the key that carries its services included.
const EFFECT_EMIT_DIRS = ['ui-router-effect'].map(distDir);

// RouteTypes' `transition` is program-wide too: alone, beside the registry's snapshot, and beside an app's own.
const ROUTE_TRANSITION_PROGRAMS = Object.entries({
  runtime: ['ui-router-effect', 'ui-router-runtime'],
  registry: ['ui-router-effect', 'ui-router-registry', 'ui-router-runtime'],
  snapshot: ['ui-router-effect'],
  undeclared: ['ui-router-effect'],
}).flatMap(([dir, packages]): [string, string[]][] => [
  [`route-transition/${dir}/tsconfig.fixture.json`, packages.map(distDir)],
  [
    `route-transition/${dir}/tsconfig.fixture.nodenext.json`,
    packages.map(distDir),
  ],
]);

// The same consumer on the effect 3 alias, the older major in the peer range.
const ROUTE_TRANSITION_EFFECT3 =
  'route-transition/runtime/tsconfig.fixture.effect3.json';

// `UIRouterAppTypes` is global, so each way an app declares it, or doesn't, is a program of its own.
const REGISTRY_DATA_DIRS = ['ui-router-registry', 'ui-router-signals'].map(
  distDir,
);

const REGISTRY_DATA_PROGRAMS = [
  'undeclared',
  'undeclared-unregistered',
  'any',
  'any-optional',
  'object',
  'object-optional',
  'object-unregistered',
  'other-member',
].flatMap((dir) => [
  `registry-data/${dir}/tsconfig.fixture.json`,
  `registry-data/${dir}/tsconfig.fixture.exact.json`,
  `registry-data/${dir}/tsconfig.fixture.loose.json`,
]);

// Without `strict`, and with skipLibCheck off: every registry entry's declarations must check there too.
const REGISTRY_LOOSE_DIRS = [...REGISTERED_DIRS, distDir('ui-router-runtime')];

// RouteTypes' `transition` is program-wide too: the runtime's with core and without, core's, neither's, no ui-router-effect, and no states.
const REGISTRY_TRANSITION_PROGRAMS = Object.entries({
  runtime: CORELESS_REGISTRY_DIRS,
  coreless: CORELESS_REGISTRY_DIRS,
  core: ['ui-router-effect', 'ui-router-registry'].map(distDir),
  structural: ['ui-router-effect', 'ui-router-registry'].map(distDir),
  effectless: ['ui-router-registry', 'ui-router-signals'].map(distDir),
  unregistered: [
    'ui-router-effect',
    'ui-router-registry',
    'ui-router-runtime',
  ].map(distDir),
}).flatMap(([dir, dirs]): [string, string[]][] => [
  [`registry-transition/${dir}/tsconfig.fixture.json`, dirs],
  [`registry-transition/${dir}/tsconfig.fixture.nodenext.json`, dirs],
]);

// The routed consumers register states whose components read the registry.
const ROUTED_DIRS = ['lit-ui-router', 'ui-router-registry'].map(distDir);

const ROUTED_PROGRAMS = ['classes', 'templates', 'legacy'].flatMap((dir) => [
  `routed/${dir}/tsconfig.fixture.json`,
  `routed/${dir}/tsconfig.fixture.nodenext.json`,
]);

// Programs a leg older than their floor skips: void-typed templates stop the
// circularity only from TypeScript 5.5, and `includes` copied out of a registered snapshot
// runs 5.x and 6.0 out of memory or time.
const MIN_VERSION = new Map([
  ['routed/templates/tsconfig.fixture.json', [5, 5]],
  ['routed/templates/tsconfig.fixture.nodenext.json', [5, 5]],
  ['registry-emit/registered-spread/tsconfig.fixture.json', [7, 0]],
  ['registry-emit/registered-spread/tsconfig.fixture.nodenext.json', [7, 0]],
]);

// Each config is one consumer program, keyed to the dist dirs it must load.
const CONFIGS = new Map([
  [BASE_CONFIG, PACKAGE_DIRS],
  ['tsconfig.fixture.nodenext.json', PACKAGE_DIRS],
  ...DECLARED_DATA_PROGRAMS.map((config): [string, string[]] => [
    config,
    DECLARED_DATA_DIRS,
  ]),
  [TO_RUNTIME_PROGRAM, TO_RUNTIME_DIRS],
  ['registered/tsconfig.fixture.json', REGISTERED_DIRS],
  ['registered/tsconfig.fixture.nodenext.json', REGISTERED_DIRS],
  ['barrels/tsconfig.fixture.json', CORELESS_REGISTRY_DIRS],
  ['barrels/tsconfig.fixture.nodenext.json', CORELESS_REGISTRY_DIRS],
  ['registry-runtime/tsconfig.fixture.json', REGISTRY_RUNTIME_DIRS],
  ['registry-runtime/tsconfig.fixture.nodenext.json', REGISTRY_RUNTIME_DIRS],
  ['compat/tsconfig.fixture.json', COMPAT_DIRS],
  ['compat/tsconfig.fixture.nodenext.json', COMPAT_DIRS],
  ['runtime-root/tsconfig.fixture.json', COMPAT_DIRS],
  ['runtime-root/tsconfig.fixture.nodenext.json', COMPAT_DIRS],
  ['coreless/tsconfig.fixture.json', CORELESS_DIRS],
  ['coreless/tsconfig.fixture.nodenext.json', CORELESS_DIRS],
  ['coreless/server/tsconfig.fixture.json', CORELESS_SERVER_DIRS],
  ['coreless/server/tsconfig.fixture.nodenext.json', CORELESS_SERVER_DIRS],
  ['coreless/ssr/tsconfig.fixture.json', CORELESS_SSR_DIRS],
  ['coreless/ssr/tsconfig.fixture.nodenext.json', CORELESS_SSR_DIRS],
  ['coreless/ssr-pending/tsconfig.fixture.json', CORELESS_SSR_PENDING_DIRS],
  [
    'coreless/ssr-pending/tsconfig.fixture.nodenext.json',
    CORELESS_SSR_PENDING_DIRS,
  ],
  ['runtimeless/tsconfig.fixture.json', RUNTIMELESS_DIRS],
  ['runtimeless/tsconfig.fixture.nodenext.json', RUNTIMELESS_DIRS],
  ...CORELESS_REGISTRY_PROGRAMS.map((config): [string, string[]] => [
    config,
    CORELESS_REGISTRY_DIRS,
  ]),
  ...ROUTED_PROGRAMS.map((config): [string, string[]] => [config, ROUTED_DIRS]),
  ...TAG_MAP_PROGRAMS.map((config): [string, string[]] => [
    config,
    TAG_MAP_DIRS,
  ]),
  ...SSR_CORE_PROGRAMS.map((config): [string, string[]] => [
    config,
    SSR_TAG_MAP_DIRS,
  ]),
  ...SSR_RUNTIME_PROGRAMS.map((config): [string, string[]] => [
    config,
    SSR_RUNTIME_DIRS,
  ]),
  ['tag-map/signals/tsconfig.fixture.json', SIGNALS_RUNTIME_DIRS],
  ['tag-map/signals/tsconfig.fixture.nodenext.json', SIGNALS_RUNTIME_DIRS],
  ['tag-map/mobx/tsconfig.fixture.json', MOBX_RUNTIME_DIRS],
  ['tag-map/mobx/tsconfig.fixture.nodenext.json', MOBX_RUNTIME_DIRS],
  [NODE10_CONFIG, CONTROLLER_CORE_DIRS],
  ...EMIT_PROGRAMS.map((config): [string, string[]] => [config, []]),
  ...VIEW_PROGRAMS,
  ...APP_DATA_PROGRAMS.map((config): [string, string[]] => [
    config,
    APP_DATA_DIRS,
  ]),
  ...REGISTRY_EMIT_PROGRAMS.map((config): [string, string[]] => [
    config,
    REGISTRY_EMIT_DIRS,
  ]),
  ['effect-emit/tsconfig.fixture.json', EFFECT_EMIT_DIRS],
  ['effect-emit/tsconfig.fixture.nodenext.json', EFFECT_EMIT_DIRS],
  ...ROUTE_TRANSITION_PROGRAMS,
  [
    ROUTE_TRANSITION_EFFECT3,
    ['ui-router-effect', 'ui-router-runtime'].map(distDir),
  ],
  ...REGISTRY_DATA_PROGRAMS.map((config): [string, string[]] => [
    config,
    REGISTRY_DATA_DIRS,
  ]),
  ['registry-loose/tsconfig.fixture.json', REGISTRY_LOOSE_DIRS],
  ['registry-loose/tsconfig.fixture.nodenext.json', REGISTRY_LOOSE_DIRS],
  ...REGISTRY_TRANSITION_PROGRAMS,
]);

// Programs that must fail, by the codes they must report and where: the legacy
// routed consumer's own fixture proves LitStateDeclaration still infers render(),
// loading both tag maps makes lit-ui-router's built .d.ts redeclare each tag, and
// under skipLibCheck the root-first consumer's RuntimeTagMapCheck fails in its own file.
// The emit program's type checks clean, so its code comes from declaration emit alone.
const LEGACY_CODES = { codes: [2502, 7022, 7023] };

const TAG_MAP_CONFLICT_CODES = { codes: [2717], in: distDir('lit-ui-router') };

const TAG_MAP_ROOT_FIRST_CODES = { codes: [1360] };

const EMIT_CODES = { codes: [4023] };

const TOO_LONG_CODES = { codes: [7056] };

const EXPECTED_CODES = new Map<string, { codes: number[]; in?: string }>([
  ['routed/legacy/tsconfig.fixture.json', LEGACY_CODES],
  ['routed/legacy/tsconfig.fixture.nodenext.json', LEGACY_CODES],
  ...tagMapConfigs(['conflict', 'types-conflict']).map(
    (config) => [config, TAG_MAP_CONFLICT_CODES] as const,
  ),
  ...tagMapConfigs(['root-first', 'types-root-first']).map(
    (config) => [config, TAG_MAP_ROOT_FIRST_CODES] as const,
  ),
  ...EMIT_PROGRAMS.map((config) => [config, EMIT_CODES] as const),
  ['registry-emit/registered-spread/tsconfig.fixture.json', TOO_LONG_CODES],
  [
    'registry-emit/registered-spread/tsconfig.fixture.nodenext.json',
    TOO_LONG_CODES,
  ],
]);

// One line per error, repeats included. No lit-ui-router-ssr file is here: lit-ui-router/context and lit-ui-router/view load the core router's declarations.
const CORELESS_SSR_PENDING = [
  'context.d.ts',
  'core.d.ts',
  'events.d.ts',
  'interface.d.ts',
  'lit-view-config.d.ts',
  'ui-view.d.ts',
  'view-builder.d.ts',
].map((file) => ({ file: `${distDir('lit-ui-router')}${file}`, code: 2306 }));

// The names the registry's root shares with a sibling: `TypedRouteSnapshot` alone, one TS2308 in each barrel.
const SHARED_EXPORTS = ['effect.ts', 'signals.ts'].map((file) => ({
  file: join(here, 'barrels', file),
  code: 2308,
}));

const PENDING_ERRORS = new Map<string, { file: string; code: number }[]>([
  ['coreless/ssr-pending/tsconfig.fixture.json', CORELESS_SSR_PENDING],
  ['coreless/ssr-pending/tsconfig.fixture.nodenext.json', CORELESS_SSR_PENDING],
  ['barrels/tsconfig.fixture.json', SHARED_EXPORTS],
  ['barrels/tsconfig.fixture.nodenext.json', SHARED_EXPORTS],
]);

type Reported = { code: number; fileName: string | undefined };

const errorKey = ({ code, fileName }: Reported): string =>
  `${fileName && realPath(fileName)}: TS${code}`;

// undefined for a program with no pending errors
function reportsPending(
  configFile: string,
  diagnostics: Reported[],
): boolean | undefined {
  const pending = PENDING_ERRORS.get(configFile);

  if (!pending) return undefined;

  const unlisted = diagnostics.map(errorKey);
  let ok = true;

  for (const { file, code } of pending) {
    const key = errorKey({ code, fileName: file });
    const index = unlisted.indexOf(key);

    if (index === -1) {
      console.error(`  no longer reported; delete it from the list: ${key}`);
      ok = false;
    } else {
      unlisted.splice(index, 1);
    }
  }

  return ok && unlisted.length === 0;
}

// undefined for a program that must check clean
function reportsExpected(
  configFile: string,
  diagnostics: Reported[],
): boolean | undefined {
  const expected = EXPECTED_CODES.get(configFile);

  if (!expected) return reportsPending(configFile, diagnostics);
  const reportDir = expected.in ?? resolve(here, dirname(configFile)) + sep;

  const codes = new Set<number>();

  for (const { code, fileName } of diagnostics) {
    if (fileName && realPath(fileName)?.startsWith(reportDir)) codes.add(code);
  }

  return expected.codes.every((code) => codes.has(code));
}

const legConfigs = (leg: string) =>
  [...CONFIGS.keys()].filter(
    (config) => config !== NODE10_CONFIG || leg.startsWith('typescript-5.'),
  );

function belowFloor(version: string, configFile: string): boolean {
  const floor = MIN_VERSION.get(configFile);

  if (!floor) return false;
  const [major = 0, minor = 0] = version.split('.').map(Number);

  return major < floor[0] || (major === floor[0] && minor < floor[1]);
}

const programDirs = (configFile: string) =>
  CONFIGS.get(configFile) ?? PACKAGE_DIRS;

// undefined for a path that does not resolve
function realPath(fileName: string): string | undefined {
  try {
    return resolve(realpathSync(fileName));
  } catch {
    return undefined;
  }
}

// A file we cannot resolve is treated as ours: it means the compiler reported
// against something we planted or mangled, which must never be tolerated.
function ownsPath(fileName: string): boolean {
  const normalized = realPath(fileName);

  if (normalized === undefined) return true;

  if (normalized.startsWith(here + sep)) return true;

  return PACKAGE_DIRS.some((dir) => normalized.startsWith(dir));
}

function loadConfig(ts: ClassicApi, configFile: string): TS.ParsedCommandLine {
  let fatal: string | undefined;

  const host = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic: TS.Diagnostic) => {
      fatal = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    },
  };

  const parsed = ts.getParsedCommandLineOfConfigFile(
    join(here, configFile),
    undefined,
    host,
  );

  if (!parsed || fatal) {
    throw new Error(`failed to parse ${configFile}: ${fatal ?? 'unknown'}`);
  }

  return parsed;
}

function check(
  specifier: string,
  configFile: string,
  extraRootNames: string[] = [],
) {
  // SAFETY: every API_VERSIONS alias exports the classic compiler API
  const ts = require(specifier) as ClassicApi;
  const parsed = loadConfig(ts, configFile);

  const program = ts.createProgram({
    rootNames: [...parsed.fileNames, ...extraRootNames],
    options: parsed.options,
  });

  // guard: the packages under test must actually be in the program (built)
  const files = program.getSourceFiles().map((file) => file.fileName);

  const missing = programDirs(configFile).filter(
    (dir) =>
      !files.some((file) =>
        resolve(ts.sys.realpath ? ts.sys.realpath(file) : file).startsWith(dir),
      ),
  );

  if (missing.length > 0) {
    throw new Error(
      `dist .d.ts missing from program (run \`turbo run build\` first):\n  ${missing.join('\n  ')}`,
    );
  }

  const diagnostics = ts.getPreEmitDiagnostics(program);
  const owned: TS.Diagnostic[] = [];
  let foreign = 0;

  for (const diagnostic of diagnostics) {
    if (!diagnostic.file || ownsPath(diagnostic.file.fileName)) {
      owned.push(diagnostic);
    } else {
      foreign += 1;
    }
  }

  return { ts, owned, foreign, fileCount: files.length };
}

// TypeScript 7 equivalent of check(). Diagnostics come back as plain objects
// ({ fileName, pos, end, code, category, text }) rather than ts.Diagnostic.
async function checkNative(
  open: NativeOpen,
  configFile: string,
  fileSystem?: RequestFileSystem,
) {
  const { version, errorCategory, program, close } = await open(
    resolve(here, configFile),
    fileSystem,
  );

  try {
    if (!program) throw new Error(`no project for ${configFile}`);

    const files = program.getSourceFileNames();

    const missing = programDirs(configFile).filter(
      (dir) => !files.some((file) => resolve(file).startsWith(dir)),
    );

    if (missing.length > 0) {
      throw new Error(
        `dist .d.ts missing from program (run \`turbo run build\` first):\n  ${missing.join('\n  ')}`,
      );
    }

    const owned: NativeDiagnostic[] = [];
    let foreign = 0;

    const diagnostics = [
      ...program.getConfigFileParsingDiagnostics(),
      ...program.getGlobalDiagnostics(),
      ...program.getSyntacticDiagnostics(),
      ...program.getSemanticDiagnostics(),
      // reported only with `declaration` on, as getPreEmitDiagnostics does for the classic legs
      ...program.getDeclarationDiagnostics(),
    ];

    for (const diagnostic of diagnostics) {
      if (diagnostic.category !== errorCategory) continue;

      if (!diagnostic.fileName || ownsPath(diagnostic.fileName)) {
        owned.push(diagnostic);
      } else {
        foreign += 1;
      }
    }

    return { version, owned, foreign, fileCount: files.length };
  } finally {
    close();
  }
}

function formatNative(diagnostics: NativeDiagnostic[]): string {
  return diagnostics
    .map((d) => `  ${d.fileName ?? '<unknown>'}: TS${d.code}: ${d.text}`)
    .join('\n');
}

async function runNative(open: NativeOpen, configFile: string) {
  const { version, owned, foreign, fileCount } = await checkNative(
    open,
    configFile,
  );

  const label = `TS ${version} · ${configFile}`;

  const expected = reportsExpected(
    configFile,
    owned.map(({ code, fileName }) => ({ code, fileName })),
  );

  if (expected) {
    console.log(`✔ ${label} — reports the expected errors`);

    return true;
  }

  if (expected === false || owned.length > 0) {
    console.error(`✖ ${label}`);
    console.error(formatNative(owned));

    return false;
  }

  const foreignNote =
    foreign > 0 ? ` (${foreign} third-party diagnostics ignored)` : '';

  console.log(`✔ ${label} — ${fileCount} files checked${foreignNote}`);

  return true;
}

function run(specifier: string, configFile: string) {
  // SAFETY: every API_VERSIONS alias exports the classic compiler API
  const { version } = require(specifier) as ClassicApi;

  if (belowFloor(version, configFile)) {
    console.log(`- TS ${version} · ${configFile} — skipped below its floor`);

    return true;
  }

  const { ts, owned, foreign, fileCount } = check(specifier, configFile);

  const label = `TS ${ts.version} · ${configFile}`;

  const expected = reportsExpected(
    configFile,
    owned.map(({ code, file }) => ({ code, fileName: file?.fileName })),
  );

  if (expected) {
    console.log(`✔ ${label} — reports the expected errors`);

    return true;
  }

  if (expected === false || owned.length > 0) {
    const formatHost: TS.FormatDiagnosticsHost = {
      getCurrentDirectory: () => here,
      getCanonicalFileName: (fileName) => fileName,
      getNewLine: () => '\n',
    };

    console.error(`✖ ${label}`);
    console.error(ts.formatDiagnosticsWithColorAndContext(owned, formatHost));

    return false;
  }

  const foreignNote =
    foreign > 0 ? ` (${foreign} third-party diagnostics ignored)` : '';

  console.log(`✔ ${label} — ${fileCount} files checked${foreignNote}`);

  return true;
}

// Self-test: prove the harness can fail. Compiles a probe .d.ts alongside the
// fixtures, then asserts the floor leg rejects it and the current leg accepts
// it. Guards against a filter/ownership bug that would classify everything as
// third-party and stay green forever. If the floor is ever raised past 5.4,
// this fails loudly — pick a newer-syntax probe.
//
// Probes live in a scratch dir, never in packages/*/dist — concurrent tasks
// in the same graph (test × test:matrix, pack:all packing dist) race any mutation
// of shared build outputs.
const PROBE = 'export type __dtsBacktestProbe = NoInfer<string>;\n';

// The native leg has its own ownership filter, so it needs its own proof. An
// unresolvable name must surface as an owned diagnostic, not a tolerated one.
const NATIVE_PROBE =
  'export type __dtsBacktestNativeProbe = __NoSuchTypeExists__;\n';

// Under `here` (not os.tmpdir()) so ownsPath() owns the probe diagnostics;
// outside this task's turbo `inputs` so the scratch lifecycle never dirties
// the cache hash.
function withProbeFile<T>(probe: string, body: (probePath: string) => T): T {
  mkdirSync(join(here, '.probe-scratch'), { recursive: true });
  const scratchDir = mkdtempSync(join(here, '.probe-scratch', 'run-'));
  const probePath = join(scratchDir, 'probe.d.ts');
  writeFileSync(probePath, probe);

  try {
    return body(probePath);
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }
}

const probeDiagnostic = (fileName: string | undefined) =>
  fileName?.endsWith('probe.d.ts') ?? false;

function selftest() {
  const floor = API_VERSIONS[0];
  const current = API_VERSIONS[API_VERSIONS.length - 1];

  return withProbeFile(PROBE, (probePath) => {
    const floorRun = check(floor, BASE_CONFIG, [probePath]);

    const probeCaught = floorRun.owned.some((diagnostic) =>
      probeDiagnostic(diagnostic.file?.fileName),
    );

    if (!probeCaught) {
      console.error(
        `✖ selftest — TS ${floorRun.ts.version} did not reject the NoInfer probe in ${probePath}`,
      );

      return false;
    }

    const currentRun = check(current, BASE_CONFIG, [probePath]);

    if (currentRun.owned.length > 0) {
      console.error(
        `✖ selftest — TS ${currentRun.ts.version} unexpectedly rejected the NoInfer probe`,
      );

      return false;
    }

    console.log(
      `✔ selftest — floor TS ${floorRun.ts.version} rejects the probe, current TS ${currentRun.ts.version} accepts it`,
    );

    return true;
  });
}

async function selftestNative() {
  // in-memory overlay under `here`: relative paths resolve as on disk
  const probeDir = join(here, '.probe-native');
  const probeConfig = join(probeDir, 'tsconfig.json');

  const fileSystem = createFileSystemLayer([
    [
      probeConfig,
      JSON.stringify({
        extends: `../${BASE_CONFIG}`,
        include: ['../fixtures/**/*.ts', './probe.d.ts'],
      }),
    ],
    [join(probeDir, 'probe.d.ts'), NATIVE_PROBE],
  ]);

  const { version, owned } = await checkNative(open71, probeConfig, fileSystem);

  const caught = owned.some((diagnostic) =>
    probeDiagnostic(diagnostic.fileName),
  );

  if (!caught) {
    console.error(`✖ selftest native — TS ${version} did not reject the probe`);

    return false;
  }

  console.log(`✔ selftest native — TS ${version} rejects the probe`);

  return true;
}

const FULL_LEGS: readonly string[] = [
  'selftest',
  'selftest-native',
  ...API_VERSIONS,
  ...NATIVE_LEGS.map((leg) => leg.name),
];

// Start the single-threaded classic legs first so fast legs fill the tail.
const SCHEDULE_ORDER: readonly string[] = [
  ...[...API_VERSIONS].reverse(),
  ...NATIVE_LEGS.map((leg) => leg.name),
  'selftest',
  'selftest-native',
];

async function runLeg(leg: string): Promise<boolean> {
  if (leg === 'selftest') return selftest();

  if (leg === 'selftest-native') return selftestNative();

  if (API_VERSIONS.includes(leg)) {
    let ok = true;

    for (const configFile of legConfigs(leg)) {
      ok = run(leg, configFile) && ok;
    }

    return ok;
  }

  const nativeLeg = NATIVE_LEGS.find((entry) => entry.name === leg);

  if (!nativeLeg) throw new Error(`unknown leg: ${leg}`);

  let ok = true;

  for (const configFile of legConfigs(leg)) {
    ok = (await runNative(nativeLeg.open, configFile)) && ok;
  }

  return ok;
}

type OutputChunk = { stream: 'stdout' | 'stderr'; chunk: string };

type LegResult = { ok: boolean; output: OutputChunk[] };

const SELF_PATH = fileURLToPath(import.meta.url);

function spawnLeg(leg: string): Promise<LegResult> {
  return new Promise((resolveResult) => {
    const child = spawn(
      process.execPath,
      [...process.execArgv, SELF_PATH, `--leg=${leg}`],
      {
        cwd: here,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    const output: OutputChunk[] = [];

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      output.push({ stream: 'stdout', chunk });
    });
    child.stderr.on('data', (chunk: string) => {
      output.push({ stream: 'stderr', chunk });
    });

    let settled = false;

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      output.push({ stream: 'stderr', chunk: `${error.message}\n` });
      resolveResult({ ok: false, output });
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;

      if (signal) {
        output.push({
          stream: 'stderr',
          chunk: `leg ${leg} exited via signal ${signal}\n`,
        });
      }

      resolveResult({ ok: code === 0, output });
    });
  });
}

async function runFullParallel(): Promise<boolean> {
  const results = new Map<string, LegResult>();

  const concurrency = Math.max(
    1,
    Math.min(SCHEDULE_ORDER.length, availableParallelism()),
  );

  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < SCHEDULE_ORDER.length) {
      const leg = SCHEDULE_ORDER[next++];
      results.set(leg, await spawnLeg(leg));
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));

  let ok = true;

  for (const leg of FULL_LEGS) {
    const result = results.get(leg);

    if (!result) {
      console.error(`✖ leg ${leg} produced no result`);
      ok = false;
      continue;
    }

    for (const entry of result.output) {
      if (entry.stream === 'stdout') process.stdout.write(entry.chunk);
      else process.stderr.write(entry.chunk);
    }

    ok = result.ok && ok;
  }

  return ok;
}

const main = async (): Promise<void> => {
  // --leg is the internal worker flag used by runFullParallel().
  const legArg = process.argv
    .find((arg) => arg.startsWith('--leg='))
    ?.slice('--leg='.length);

  // --versions=current runs only the repo-current (native `typescript`) leg; the
  // default full matrix fans out all legs across child processes.
  const versionsArg = process.argv
    .find((arg) => arg.startsWith('--versions='))
    ?.slice('--versions='.length);

  if (legArg !== undefined && versionsArg !== undefined) {
    console.error('--leg cannot be combined with --versions');
    process.exitCode = 2;

    return;
  }

  if (legArg !== undefined) {
    if (!FULL_LEGS.includes(legArg)) {
      console.error(
        `unknown --leg=${legArg} (expected ${FULL_LEGS.join('|')})`,
      );
      process.exitCode = 2;

      return;
    }

    if (!(await runLeg(legArg))) process.exitCode = 1;

    return;
  }

  if (versionsArg !== undefined && !['current', 'full'].includes(versionsArg)) {
    console.error(`unknown --versions=${versionsArg} (expected current|full)`);
    process.exitCode = 2;

    return;
  }

  if (versionsArg === 'current') {
    let ok = await selftestNative();

    for (const configFile of legConfigs('typescript')) {
      ok = (await runNative(open71, configFile)) && ok;
    }

    if (!ok) process.exitCode = 1;

    return;
  }

  if (!(await runFullParallel())) process.exitCode = 1;
};

if (import.meta.main) await main();
