import { createTestHarness, type TestHarness, type TestHarnessOptions } from '@chrischall/mcp-utils/test';
import { registerAppTools } from '../src/tools/apps.js';
import { registerTestFlightTools } from '../src/tools/testflight.js';
import { registerReviewTools } from '../src/tools/reviews.js';
import { registerUserTools } from '../src/tools/users.js';

/**
 * A harness over every write-bearing registrar. Created without an elicitation
 * handler it is a client that cannot be prompted, so gated writes take the
 * two-step confirm-token path (MCP_CONFIRM_MODE defaults to ask-user). Drive
 * it with `confirmPreview` / `callConfirmed` from `@chrischall/mcp-utils/test`.
 */
export function writeHarness(options?: TestHarnessOptions): Promise<TestHarness> {
  return createTestHarness((server) => {
    registerAppTools(server);
    registerTestFlightTools(server);
    registerReviewTools(server);
    registerUserTools(server);
  }, options);
}

/** The phase-1 `preview` of this server's gated writes (`confirmPreview` types it `unknown`). */
export interface WritePreview {
  method: string;
  path: string;
  action?: string;
  note?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the JSON:API body the write would send
  willSend?: any;
}
