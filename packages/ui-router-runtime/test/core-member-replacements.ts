import { Param, type RawParams, type Transition } from '../src/index.ts';

/** Core's `transition.dynamic()`. */
export const isDynamic = (transition: Transition): boolean => {
  const { from, to, entering, exiting } = transition.treeChanges();

  return (
    !transition.options().reload &&
    transition.$to() === transition.$from() &&
    entering.length + exiting.length === 0 &&
    to.some((node, index) =>
      (node.diff(from[index]) || []).some((param) => param.dynamic),
    )
  );
};

/** Core's `transition.paramsChanged()`. */
export const paramsChanged = (transition: Transition): RawParams => {
  const { from, to } = transition.treeChanges();
  const after = transition.params();

  return Object.fromEntries(
    Param.changed(
      [...to, ...from].flatMap((node) => node.paramSchema),
      transition.params('from'),
      after,
    ).map(({ id }) => [id, after[id]]),
  );
};
