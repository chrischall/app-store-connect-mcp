import { join } from 'node:path';
import { defineServerBootSuite } from '@chrischall/mcp-utils/test';

// The npm bin boots with node_modules and the .mcpb bundle boots without them;
// both must answer tools/list with no ASC key configured (the deferred
// config-error contract: the start-time app listing fails soft to no enum).
defineServerBootSuite({
  root: join(import.meta.dirname, '..'),
  minTools: 22,
  mustInclude: ['asc_healthcheck', 'list_customer_reviews'],
  blankEnv: [
    'APP_STORE_CONNECT_KEY_ID',
    'APP_STORE_CONNECT_ISSUER_ID',
    'APP_STORE_CONNECT_PRIVATE_KEY',
    'APP_STORE_CONNECT_PRIVATE_KEY_PATH',
  ],
});
