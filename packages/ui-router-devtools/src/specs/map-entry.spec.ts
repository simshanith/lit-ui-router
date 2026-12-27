import { expect, it } from 'vitest';

it('imports and draws in Node, with no DOM and no canvas', async () => {
  expect(globalThis.document).toBeUndefined();

  const { layoutNested, renderMapSvg } = await import('../map.ts');

  const layout = layoutNested({
    states: [{ name: 'app' }, { name: 'app.home', parent: 'app' }],
    size: { width: 480, height: 240 },
  });

  expect(renderMapSvg(layout)).toMatch(/^<svg /);
});

it('imports the tokens in Node', async () => {
  const { tokensCss } = await import('../tokens.ts');

  expect(tokensCss()).toContain('--uird-ink:');
});

it('exports layout, drawing, routing and colours, and none of the pieces underneath', async () => {
  expect(Object.keys(await import('../map.ts')).sort()).toEqual([
    'layoutNested',
    'mapBoxes',
    'monoWidth',
    'renderMapSvg',
    'route',
  ]);

  expect(Object.keys(await import('../tokens.ts')).sort()).toEqual([
    'TOKENS',
    'tokenValue',
    'tokensCss',
  ]);
});
