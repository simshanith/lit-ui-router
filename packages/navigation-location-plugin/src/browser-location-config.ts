import type { LocationConfig } from '@uirouter/core';

/**
 * @uirouter/core's `BrowserLocationConfig`, copied so the plugin runs on either core (#2667):
 * a `LocationConfig` that reads the browser's `location` and `<base href>`.
 *
 * @internal
 */
export class BrowserLocationConfig implements LocationConfig {
  private readonly _isHtml5: boolean;

  private _baseHref: string | undefined = undefined;

  private _hashPrefix = '';

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- core's signature takes the router and ignores it
  constructor(_router?: unknown, isHtml5 = false) {
    this._isHtml5 = isHtml5;
  }

  port(): number {
    if (location.port) return Number(location.port);

    return this.protocol() === 'https' ? 443 : 80;
  }

  protocol(): string {
    return location.protocol.replace(/:/g, '');
  }

  host(): string {
    return location.hostname;
  }

  html5Mode(): boolean {
    return this._isHtml5;
  }

  hashPrefix(newPrefix?: string): string {
    return newPrefix === undefined
      ? this._hashPrefix
      : (this._hashPrefix = newPrefix);
  }

  baseHref(href?: string): string {
    if (href !== undefined) this._baseHref = href;

    this._baseHref ??= this._getBaseHref();

    return this._baseHref;
  }

  private _getBaseHref(): string {
    const baseTag = document.getElementsByTagName('base')[0];

    if (baseTag?.href) return baseTag.href.replace(/^([^/:]*:)?\/\/[^/]*/, '');

    return this._isHtml5 ? '/' : location.pathname || '/';
  }

  dispose(): void {}
}
