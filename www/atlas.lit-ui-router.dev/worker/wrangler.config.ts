import { defineWranglerConfig } from 'wrangler/experimental-config';

// The staged site, with its _headers and _redirects.
export default defineWranglerConfig({ assetsDirectory: '../dist' });
