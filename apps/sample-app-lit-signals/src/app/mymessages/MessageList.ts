import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import { computed, SignalWatcher, watch } from '@lit-labs/signals';
import type { UIViewInjectedProps } from 'lit-ui-router';

import MessagesStore from './messagesStore.js';
import type { MessageListResolves } from 'sample-app-shared/app/mymessages/interface.js';
import 'sample-app-shared/app/mymessages/MessageTable.js';

@customElement('sample-message-list')
export class MessageList extends SignalWatcher(LitElement) {
  createRenderRoot() {
    return this;
  }

  constructor(public uiViewProps: UIViewInjectedProps<MessageListResolves>) {
    super();
  }

  get folder() {
    return this.uiViewProps.resolves.folder;
  }

  // A folder change builds a new instance, so only the store moves this signal.
  readonly messages = computed(() =>
    MessagesStore.loaded
      ? MessagesStore.byFolder(this.folder._id)
      : (this.uiViewProps.resolves.messages ?? []),
  );

  render() {
    return html`<div class="messagelist">
      <div class="messages">
        <sample-message-table
          .columns=${this.folder.columns}
          .messages=${watch(this.messages)}
        ></sample-message-table>
      </div>
    </div>`;
  }
}

export default MessageList;
