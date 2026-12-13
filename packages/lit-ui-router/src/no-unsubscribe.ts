// The one unsubscribe every final answer hands out, so a requester can tell "final" from "may call again" by identity.

/**
 * The unsubscribe a provider hands out when its value is final: it will not call again.
 *
 * @internal
 */
export const noUnsubscribe = (): void => {};
