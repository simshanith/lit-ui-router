import { AppConfig } from '../global/appModules.js';
import type { Message } from './interface.js';

export function orderBy(predicate: string) {
  let descending = 1;

  if (predicate.startsWith('+') || predicate.startsWith('-')) {
    descending = predicate.startsWith('-') ? -1 : 1;
    predicate = predicate.slice(1);
  }

  return (a: Message, b: Message) => {
    let result = 0;
    // SAFETY: sort predicates name fields every message carries
    const valA = a[predicate] as string | number | boolean;
    // SAFETY: as for valA
    const valB = b[predicate] as string | number | boolean;

    if (valA < valB) result = -1;

    if (valA > valB) result = 1;

    return result * descending;
  };
}

class MessageListUI {
  proximalMessageId(messages: Message[], messageId: string) {
    const sorted = messages.sort(orderBy(AppConfig.sort));
    const idx = sorted.findIndex((msg: Message) => msg._id === messageId);
    const proximalIdx = sorted.length > idx + 1 ? idx + 1 : idx - 1;

    return proximalIdx >= 0 ? sorted[proximalIdx]._id : undefined;
  }
}

const instance = new MessageListUI();

export default instance;
