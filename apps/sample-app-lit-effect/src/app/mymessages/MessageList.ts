import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import type { UIViewInjectedProps } from 'lit-ui-router';

import type { MessageListResolves } from 'sample-app-shared/app/mymessages/interface.js';
import 'sample-app-shared/app/mymessages/MessageTable.js';

import { RefController } from 'lit-ui-router-effect';
import { byFolder, messages$, type MessagesSnapshot } from './messagesStore.js';

@customElement('sample-message-list')
export class MessageList extends LitElement {
  createRenderRoot() {
    return this;
  }

  constructor(public uiViewProps: UIViewInjectedProps<MessageListResolves>) {
    super();
  }

  // Re-renders when the messages cache changes (message sent, drafted,
  // deleted, marked read) — the route's `messages` resolve only covers the
  // initial load. The current folder comes from (non-reactive) view props, so
  // render() derives fresh data via the getters below; this controller only
  // needs to signal that the underlying cache moved.
  storeUpdates = new RefController(
    this,
    [messages$],
    (snapshot: MessagesSnapshot) => snapshot,
  );

  get folder() {
    return this.uiViewProps.resolves.folder;
  }

  get messages() {
    const snapshot = this.storeUpdates.value;

    return snapshot.loaded
      ? byFolder(snapshot, this.folder._id)
      : (this.uiViewProps.resolves.messages ?? []);
  }

  render() {
    return html`<div class="messagelist">
      <div class="messages">
        <sample-message-table
          .columns=${this.folder.columns}
          .messages=${this.messages}
        ></sample-message-table>
      </div>
    </div>`;
  }
}

export default MessageList;
