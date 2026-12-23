import { definePrerender } from 'ui-router-server/vite';

import { fail } from './throws.ts';

export default definePrerender(() => fail());
