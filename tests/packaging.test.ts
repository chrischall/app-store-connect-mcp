import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkManifestRoster, checkPackaging, checkReleaseFiles, listRegisteredTools } from '@chrischall/mcp-utils/test';
import { registerAppTools } from '../src/tools/apps.js';
import { registerTestFlightTools } from '../src/tools/testflight.js';
import { registerReviewTools } from '../src/tools/reviews.js';
import { registerSalesTools } from '../src/tools/sales.js';
import { registerUserTools } from '../src/tools/users.js';
import { registerHealthcheckTools } from '../src/tools/health.js';

const root = join(import.meta.dirname, '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));

describe('packaging', () => {
  it('meets the fleet publish invariants (package.json, plugin.json, .mcp.json, server.json, manifest.json)', () => {
    expect(checkPackaging({ root })).toEqual([]);
  });

  it('registers every version-bearing file with release-please', () => {
    expect(checkReleaseFiles({ root, versionFiles: ['src/index.ts'] })).toEqual([]);
  });

  it('lists exactly the served tools in manifest.json and the README', async () => {
    const registered = await listRegisteredTools([
      registerAppTools,
      registerTestFlightTools,
      (server) => registerReviewTools(server),
      registerSalesTools,
      registerUserTools,
      (server) => registerHealthcheckTools(server, { request: async () => ({}) } as never, () => undefined),
    ]);
    expect(checkManifestRoster({ root, registered, readme: true })).toEqual([]);
  });

  it('keeps the registry name and the bin unscoped while npm publishes the scoped package', () => {
    expect(read('server.json').name).toBe('io.github.chrischall/app-store-connect-mcp');
    expect(read('package.json').name).toBe('@chrischall/app-store-connect-mcp');
    expect(Object.keys(read('package.json').bin)).toEqual(['app-store-connect-mcp']);
  });
});
