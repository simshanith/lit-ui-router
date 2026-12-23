import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import ts from 'typescript';
import { describe, it, expect } from 'vitest';
import { bundleEntry, bundlers, PRODUCTION_DEFINE } from '@tools/bundle-probe';
import type { RawParams } from '@uirouter/core';

const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

const runtimeEntry = path.join(packageDir, 'dist/runtime.js');

const defaultEntry = path.join(packageDir, 'dist/index.js');

const scratchRoot = path.join(packageDir, 'node_modules/.runtime-probe');

const bundleFixture = async (
  source: string,
  bundler: (typeof bundlers)[number],
) => {
  mkdirSync(scratchRoot, { recursive: true });
  const dir = mkdtempSync(path.join(scratchRoot, 'runtime-probe-'));
  const entry = path.join(dir, 'app.ts');

  try {
    writeFileSync(entry, source, 'utf8');

    return await bundleEntry(entry, bundler, {
      minify: true,
      external: ['lit', '@oxc-project/runtime'],
      define: PRODUCTION_DEFINE,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/** Walks all relative `.d.ts` imports reachable from `entryDts` and returns every module specifier referenced. */
const collectDtsImports = (entryDts: string): string[] => {
  const seen = new Set<string>();
  const specifiers = new Set<string>();
  const queue = [entryDts];
  const importRe = /(?:from|import)\s+['"]([^'"]+)['"]/g;

  while (queue.length > 0) {
    const file = queue.pop()!;

    if (seen.has(file)) continue;
    seen.add(file);

    const content = readFileSync(file, 'utf8');

    for (const [, specifier] of content.matchAll(importRe)) {
      specifiers.add(specifier);

      if (specifier.startsWith('.')) {
        const next = path.resolve(
          path.dirname(file),
          specifier.replace(/\.js$/, '.d.ts'),
        );

        queue.push(next);
      }
    }
  }

  return [...specifiers];
};

/** Each entry's exports: whether it is a type alone, and its distinct type parameter lists, a function-typed `const`'s included. */
const exportsOf = (entries: string[]) => {
  const program = ts.createProgram(entries, {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noLib: true,
    types: [],
  });

  const checker = program.getTypeChecker();

  return entries.map((entry) => {
    const source = program.getSourceFile(entry);
    const module = source && checker.getSymbolAtLocation(source);

    if (!module) throw new Error(`${entry} is not a built module`);

    return new Map(
      checker.getExportsOfModule(module).map((exported) => {
        const symbol =
          exported.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(exported)
            : exported;

        const lists = (symbol.declarations ?? []).flatMap((declaration) => {
          const generic =
            ts.isVariableDeclaration(declaration) && declaration.type
              ? declaration.type
              : declaration;

          const parameters = ts
            .getEffectiveTypeParameterDeclarations(
              // SAFETY: returns an empty list for a node that declares no type parameters
              generic as ts.DeclarationWithTypeParameters,
            )
            .map((parameter) => parameter.getText());

          return parameters.length > 0 ? [parameters.join(', ')] : [];
        });

        return [
          exported.name,
          {
            typeOnly: !(symbol.flags & ts.SymbolFlags.Value),
            generics: [...new Set(lists)],
          },
        ] as const;
      }),
    );
  });
};

// `.` types the runtime leaves out, with their type parameters; runtime-surface.types.ts pins the values.
const ROOT_ONLY_TYPES = {
  RoutedClassRenderer: ['T extends DefaultResolvesType = DefaultResolvesType'],
  TransEvt: [],
  UiRouterContextEvent: [],
  UiSrefElement: [],
  UiSrefTargetEvent: [],
  UiViewAddress: [],
  UiViewContextEvent: [],
};

// Shared exports whose type parameters differ on purpose.
const GENERICS_THAT_DIFFER: Record<
  string,
  { root: string[]; runtime: string[] }
> = {};

describe('lit-ui-router/runtime bundle and declaration isolation', () => {
  it.each(bundlers)(
    'bundles lit-ui-router/runtime + memoryLocationPlugin with zero @uirouter/core modules (%s)',
    async (bundler) => {
      const result = await bundleFixture(
        `
          import { UIRouterLit, uiSref, uiSrefActive, viewRendered } from ${JSON.stringify(runtimeEntry)};
          import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
          import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

          export const router = new UIRouterLit();
          router.plugin(memoryLocationPlugin);
          router.plugin(urlRulesPlugin);
          export { uiSref, uiSrefActive, viewRendered };
        `,
        bundler,
      );

      const coreInputs = result.inputs.filter((id) =>
        id.includes('@uirouter/core'),
      );

      const coreExternals = result.chunks.flatMap((chunk) =>
        chunk.externalImports.filter((spec) =>
          spec.startsWith('@uirouter/core'),
        ),
      );

      expect(coreInputs).toEqual([]);
      expect(coreExternals).toEqual([]);
      expect(
        result.inputs.filter((id) => id.endsWith('dist/deep-equals.js')),
      ).toHaveLength(1);
      expect(result.warnings).toEqual([]);
      expect(result.entry.bytes).toBeGreaterThan(0);
    },
  );

  it.each(bundlers)(
    "bundles lit-ui-router without the runtime entry's local equals (%s)",
    async (bundler) => {
      const result = await bundleFixture(
        `
          import { UIRouterLit, uiSref, uiSrefActive } from ${JSON.stringify(defaultEntry)};

          export const router = new UIRouterLit();
          export { uiSref, uiSrefActive };
        `,
        bundler,
      );

      const runtimeOnly = result.inputs.filter((id) =>
        id.endsWith('dist/deep-equals.js'),
      );

      expect(runtimeOnly).toEqual([]);
      expect(result.warnings).toEqual([]);
    },
  );

  describe.each(bundlers)('a uiSref-only import (%s)', (bundler) => {
    it.each(['dist/pure.js', 'dist/runtime-pure.js'])(
      'from %s keeps the params compare its router entry registers',
      async (entry) => {
        const result = await bundleFixture(
          `
            export { uiSref } from ${JSON.stringify(path.join(packageDir, entry))};
            export { paramsEqual } from ${JSON.stringify(path.join(packageDir, 'dist/router-hooks.js'))};
          `,
          bundler,
        );

        expect(result.chunks).toHaveLength(1);

        mkdirSync(scratchRoot, { recursive: true });
        const dir = mkdtempSync(path.join(scratchRoot, 'runtime-run-'));
        const out = path.join(dir, 'out.mjs');

        try {
          writeFileSync(out, result.entry.code, 'utf8');

          // SAFETY: the fixture re-exports router-hooks' `paramsEqual`
          const { paramsEqual } = (await import(pathToFileURL(out).href)) as {
            paramsEqual: (left: RawParams, right: RawParams) => boolean;
          };

          expect(paramsEqual({ v: [1] }, { v: [1] })).toBe(true);
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    );
  });

  it('emits dist/runtime*.d.ts transitively free of @uirouter/core imports', () => {
    for (const entry of ['dist/runtime.d.ts', 'dist/runtime-pure.d.ts']) {
      const specifiers = collectDtsImports(path.join(packageDir, entry));

      const coreRefs = specifiers.filter((spec) =>
        spec.startsWith('@uirouter/core'),
      );

      expect(coreRefs).toEqual([]);
    }
  });

  describe('type exports of the built declarations', () => {
    const [root, runtime] = exportsOf(
      ['dist/index.d.ts', 'dist/runtime.d.ts'].map((entry) =>
        path.join(packageDir, entry),
      ),
    );

    it('leaves out of the runtime entry only the pinned root types', () => {
      const rootOnly = [...root].filter(
        ([name, { typeOnly }]) => typeOnly && !runtime.has(name),
      );

      expect(
        Object.fromEntries(
          rootOnly.map(([name, { generics }]) => [name, generics]),
        ),
      ).toEqual(ROOT_ONLY_TYPES);
    });

    it('gives every shared export the same type parameters', () => {
      const differing = [...root].flatMap(([name, { generics }]) => {
        const shared = runtime.get(name);

        return shared && shared.generics.join() !== generics.join()
          ? [[name, { root: generics, runtime: shared.generics }] as const]
          : [];
      });

      expect(root.get('UIViewInjectedProps')?.generics).toHaveLength(1);
      expect(root.get('isRoutedLitElement')?.generics).toHaveLength(1);
      expect(Object.fromEntries(differing)).toEqual(GENERICS_THAT_DIFFER);
    });
  });
});
