// How the Map's boxes move to new places when its drawing changes; part of the Map's chunk, which draws them.
import type { DevtoolsPanel } from './panel.ts';

/** How long boxes take to move to their new places; `nested.ts` delays edges by as much. */
const SETTLE = 200;

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

const FLIP = 'uird-flip';

const RESCALE = 'uird-rescale';

// The Map's root and every element that stands for a state, parents first.
const MOVERS = ':is(.nested, .map), [data-name]';

const moverKey = (element: HTMLElement): string => element.dataset.name ?? '';

// The key the Map's room is measured under, beside its movers; no state has a name with a space.
const ROOM = ' room';

// A change of type size is one object changing size: the diagram scales from its old outline and its boxes ride it.
const rescale = (
  root: HTMLElement,
  was: DOMRect,
  shift: { x: number; y: number },
): void => {
  const now = root.getBoundingClientRect();
  const from = `translate(${was.x + shift.x - now.x}px, ${was.y + shift.y - now.y}px) scale(${was.width / now.width}, ${was.height / now.height})`;

  root.animate(
    [
      { transformOrigin: '0 0', transform: from },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    { id: RESCALE, duration: SETTLE, easing: EASE_OUT },
  );
};

// Whether two outlines have the same proportions, within a tenth.
const alike = (a: DOMRect, b: DOMRect): boolean =>
  Math.abs(Math.log((a.width * b.height) / (a.height * b.width))) < 0.1;

// While a box changes size its header keeps its final width, so no name is elided mid-flight, and what the box does not hold yet stays out of sight.
const holdInside = (box: HTMLElement, rtl: boolean): (() => void) => {
  // SAFETY: `renderBox` draws a header in every box
  const head = box.querySelector<HTMLElement>(':scope > .head')!;
  const width = `${head.offsetWidth}px`;
  const timing = { id: FLIP, duration: SETTLE };

  // The clip leaves room for the selection outline, and at the inline start for the default-child marker.
  const clipPath = rtl
    ? 'inset(-4px -24px -4px -4px)'
    : 'inset(-4px -4px -4px -24px)';

  // The header is measured at rest, before the box's own animation narrows or widens it.
  return () => {
    head.animate([{ minWidth: width }, { minWidth: width }], timing);
    box.animate([{ clipPath }, { clipPath }], timing);
  };
};

const sizeOf = (rect: DOMRect) => ({
  width: `${rect.width}px`,
  height: `${rect.height}px`,
});

// Only a box changes size: the root would re-centre mid-flight, and a tree node is its label.
const ease = (
  element: HTMLElement,
  was: DOMRect,
  now: DOMRect,
  { x, y, rtl }: { x: number; y: number; rtl: boolean },
): void => {
  const grows =
    element.matches('.box') &&
    (Math.abs(was.width - now.width) >= 1 ||
      Math.abs(was.height - now.height) >= 1);

  if (!grows && Math.abs(x) < 1 && Math.abs(y) < 1) return;

  const hold = grows ? holdInside(element, rtl) : undefined;
  const from: Keyframe = { transform: `translate(${x}px, ${y}px)` };
  const to: Keyframe = { transform: 'none' };

  if (grows) {
    Object.assign(from, sizeOf(was));
    Object.assign(to, sizeOf(now));
  }

  element.animate([from, to], {
    id: FLIP,
    duration: SETTLE,
    easing: EASE_OUT,
  });
  hold?.();
};

const moversOf = (host: DevtoolsPanel): HTMLElement[] => {
  return [
    ...(host.renderRoot
      .querySelector('.map-scroll')
      ?.querySelectorAll<HTMLElement>(MOVERS) ?? []),
  ];
};

// Where each state is drawn now, mid-flight included, so an interrupted move starts from what the eye sees.
export const measureMovers = (host: DevtoolsPanel): Map<string, DOMRect> => {
  const room = host.renderRoot.querySelector('.map-scroll');

  return new Map([
    ...moversOf(host).map(
      (element) =>
        [moverKey(element), element.getBoundingClientRect()] as const,
    ),
    ...(room ? [[ROOM, room.getBoundingClientRect()] as const] : []),
  ]);
};

// How far the middle of the Map's room has moved on the page since `before` was read: the panel changes size at once, and the diagram is followed from where it sat in the room.
const roomShift = (
  host: DevtoolsPanel,
  before: ReadonlyMap<string, DOMRect>,
): { x: number; y: number } => {
  const was = before.get(ROOM);

  const now = host.renderRoot
    .querySelector('.map-scroll')
    ?.getBoundingClientRect();

  return was && now
    ? {
        x: now.x + now.width / 2 - was.x - was.width / 2,
        y: now.y + now.height / 2 - was.y - was.height / 2,
      }
    : { x: 0, y: 0 };
};

// Ends the moves in flight and, when the type size changed, starts the one that scales the whole diagram.
const rescaled = (
  host: DevtoolsPanel,
  resized: boolean,
  root: HTMLElement | undefined,
  outline: DOMRect | undefined,
  shift: { x: number; y: number },
): boolean => {
  // The panel's own resize re-packs once more while the diagram is still changing size; that stays one move.
  const rescaling =
    resized ||
    root?.getAnimations().some((animation) => animation.id === RESCALE);

  for (const element of host.renderRoot.querySelectorAll('.map-scroll *'))
    for (const animation of element.getAnimations())
      if (animation.id === FLIP || animation.id === RESCALE) animation.cancel();

  if (!rescaling || !root?.matches('.nested') || !outline?.width) return false;

  // One object changing size keeps its proportions; a step that also rearranges the boxes moves them one by one.
  if (!alike(outline, root.getBoundingClientRect())) return false;

  rescale(root, outline, shift);

  return true;
};

// FLIP: each state's element starts where and as large as the state was and eases to its new place and size; a child moves relative to its parent.
export const flip = (
  host: DevtoolsPanel,
  before: ReadonlyMap<string, DOMRect>,
  resized: boolean,
): void => {
  const movers = moversOf(host);
  const room = roomShift(host, before);

  if (rescaled(host, resized, movers[0], before.get(''), room)) return;

  // A box hangs from its parent's inline-start edge, so that is the edge a shift is measured at.
  const rtl = getComputedStyle(host).direction === 'rtl';
  const edge = (rect: DOMRect) => (rtl ? rect.right : rect.x);
  const shifts = new Map<Element, { x: number; y: number }>();

  // Every box is read before any is animated, since a parent's animation would move what its children report.
  const plans = movers.map((element) => {
    const read = before.get(moverKey(element));
    const now = element.getBoundingClientRect();

    const was =
      read &&
      new DOMRect(read.x + room.x, read.y + room.y, read.width, read.height);

    const carried = shifts.get(
      element.parentElement?.closest(MOVERS) ?? element,
    ) ?? { x: 0, y: 0 };

    // A state that was not drawn rides with its parent and fades in.
    const shift = was
      ? { x: edge(was) - edge(now), y: was.y - now.y }
      : carried;

    shifts.set(element, shift);

    return {
      element,
      was: was ?? now,
      now,
      by: { x: shift.x - carried.x, y: shift.y - carried.y, rtl },
    };
  });

  for (const { element, was, now, by } of plans) ease(element, was, now, by);
};
