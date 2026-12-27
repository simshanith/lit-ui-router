import { pushToArr, guid, setProp } from './util.js';
import { AppConfig } from '../global/appModules.js';
import { restSpan } from './restSpan.js';

/**
 * This class simulates a RESTful resource, but the API calls fetch data from
 * Session Storage instead of an HTTP call.
 *
 * Once configured, it loads the initial (pristine) data from the URL provided (using HTTP).
 * It exposes GET/PUT/POST/DELETE-like API that operates on the data.  All the data is also
 * stored in Session Storage.  If any data is modified in memory, session storage is updated.
 * If the browser is refreshed, the SessionStorage object will try to fetch the existing data from
 * the session, before falling back to re-fetching the initial data using HTTP.
 *
 * For an example, please see dataSources.js
 */
export class SessionStorage {
  /**
   * Creates a new SessionStorage object
   *
   * @param sessionStorageKey The session storage key. The data will be stored in browser's session storage under this key.
   * @param sourceUrl The url that contains the initial data.
   */
  constructor(sessionStorageKey, sourceUrl) {
    let data;
    const fromSession = sessionStorage.getItem(sessionStorageKey);

    // A promise for *all* of the data.
    this._data = undefined;

    // For each data object, the _idProp defines which property has that object's unique identifier
    this._idProp = '_id';

    // A basic triple-equals equality checker for two values
    this._eqFn = (l, r) => l[this._idProp] === r[this._idProp];

    // Services required to implement the fake REST API
    this.sessionStorageKey = sessionStorageKey;

    if (fromSession) {
      try {
        // Try to parse the existing data from the Session Storage API
        data = JSON.parse(fromSession);
      } catch {
        console.log(
          'Unable to parse session messages, retrieving intial data.',
        );
      }
    }

    const stripHashKey = (obj) => setProp(obj, '$$hashKey', undefined);

    // Create a promise for the data; Either the existing data from session storage, or the initial data via fetch request
    this._data = (
      data
        ? Promise.resolve(data)
        : fetch(sourceUrl).then((resp) => resp.json())
    )
      .then(this._commit)
      .then(() => JSON.parse(sessionStorage.getItem(sessionStorageKey)))
      .then((array) => array.map(stripHashKey));
  }

  /** Saves all the data back to the session storage */
  _commit = (data) => {
    sessionStorage.setItem(this.sessionStorageKey, JSON.stringify(data));
    this._eventEmitter.dispatchEvent(new Event('commit'));

    return Promise.resolve(data);
  };

  /** Simulates a request with `verb` in a span: a delay, then provides the `thenFn` with the data */
  _request = (verb, thenFn) =>
    restSpan(verb, this.sessionStorageKey, () => {
      const promise = new Promise((resolve) => {
        setTimeout(() => resolve(this._data), AppConfig.restDelay);
      });

      return promise.then(thenFn);
    });

  /** Helper which simulates a delay, then provides the `thenFn` with the data */
  all = (thenFn) => this._request('GET', thenFn);

  /** Given a sample item, returns a promise for all the data for items which have the same properties as the sample */
  search = (exampleItem) => {
    const contains = (search, inString) =>
      ('' + inString).indexOf('' + search) !== -1;

    const matchesExample = (example, item) =>
      Object.keys(example).reduce(
        (memo, key) => memo && contains(example[key], item[key]),
        true,
      );

    return this.all((items) =>
      items.filter(matchesExample.bind(null, exampleItem)),
    );
  };

  /** Returns a promise for the item with the given identifier */
  get = (id) => {
    return this.all((items) => items.find((item) => item[this._idProp] === id));
  };

  /** Returns a promise to save the item.  It delegates to put() or post() if the object has or does not have an identifier set */
  save = (item) => {
    return item[this._idProp] ? this.put(item) : this.post(item);
  };

  /** Returns a promise to save (POST) a new item.   The item's identifier is auto-assigned. */
  post = (item) => {
    item[this._idProp] = guid();

    return this._request('POST', (items) => pushToArr(items, item)).then(
      this._commit.bind(this),
    );
  };

  /** Returns a promise to save (PUT) an existing item. */
  put = (item, eqFn = this._eqFn) => {
    return this._request('PUT', (items) => {
      const idx = items.findIndex(eqFn.bind(null, item));

      if (idx === -1) throw Error(`${item} not found in ${this}`);
      items[idx] = item;

      return this._commit(items).then(() => item);
    });
  };

  /** Returns a promise to remove (DELETE) an item. */
  remove = (item, eqFn = this._eqFn) => {
    return this._request('DELETE', (items) => {
      const idx = items.findIndex(eqFn.bind(null, item));

      if (idx === -1) throw Error(`${item} not found in ${this}`);
      items.splice(idx, 1);

      return this._commit(items).then(() => item);
    });
  };

  _eventEmitter = document.createElement('div');

  addEventListener = this._eventEmitter.addEventListener.bind(
    this._eventEmitter,
  );
  removeEventListener = this._eventEmitter.removeEventListener.bind(
    this._eventEmitter,
  );
}
