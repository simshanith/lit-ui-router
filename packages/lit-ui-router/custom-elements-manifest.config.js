import { posix } from 'node:path';

export default {
  globs: ['src/ui-{router,view}.ts', 'src/ui-{router,view}.register.ts'],
  litelement: true,
  plugins: [
    {
      // The register entries define through defineElement(), which the analyzer's customElements.define() detection misses.
      name: 'define-element-calls',
      analyzePhase({ ts, node, moduleDoc }) {
        if (
          !ts.isCallExpression(node) ||
          !ts.isIdentifier(node.expression) ||
          node.expression.text !== 'defineElement'
        ) {
          return;
        }

        const [tag, element] = node.arguments;

        if (!tag || !ts.isStringLiteral(tag) || !element) return;

        if (!ts.isIdentifier(element)) return;

        const specifier = node
          .getSourceFile()
          .statements.filter(ts.isImportDeclaration)
          .find(({ importClause }) =>
            importClause?.namedBindings?.elements?.some(
              ({ name }) => name.text === element.text,
            ),
          )?.moduleSpecifier.text;

        moduleDoc.exports = [
          ...(moduleDoc.exports ?? []),
          {
            kind: 'custom-element-definition',
            name: tag.text,
            declaration: {
              name: element.text,
              module: specifier
                ? posix
                    .join(posix.dirname(moduleDoc.path), specifier)
                    .replace(/\.js$/, '.ts')
                : moduleDoc.path,
            },
          },
        ];
      },
    },
    {
      // Cross-module define() refs come out as '/src/x.js'; rewrite to the 'src/x.ts' module paths consumers (api-viewer) resolve against.
      name: 'resolve-definition-references',
      packageLinkPhase({ customElementsManifest }) {
        for (const mod of customElementsManifest.modules) {
          for (const exp of mod.exports ?? []) {
            if (
              exp.kind === 'custom-element-definition' &&
              exp.declaration.module
            ) {
              exp.declaration.module = exp.declaration.module
                .replace(/^\//, '')
                .replace(/\.js$/, '.ts');
            }
          }
        }
      },
    },
  ],
};
