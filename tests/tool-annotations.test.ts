import { describe, expect, it } from 'vitest';
import { annotationProblems, listRegisteredTools } from '@chrischall/mcp-utils/test';
import { registerAppTools } from '../src/tools/apps.js';
import { registerTestFlightTools } from '../src/tools/testflight.js';
import { registerReviewTools } from '../src/tools/reviews.js';
import { registerSalesTools } from '../src/tools/sales.js';
import { registerUserTools } from '../src/tools/users.js';
import { registerHealthcheckTools } from '../src/tools/health.js';

/** The served tools/list (the wire, not the source). */
const served = () =>
  listRegisteredTools([
    registerAppTools,
    registerTestFlightTools,
    (server) => registerReviewTools(server),
    registerSalesTools,
    registerUserTools,
    (server) => registerHealthcheckTools(server, { request: async () => ({}) } as never, () => undefined),
  ]);

describe('tool annotations', () => {
  it('covers the full served surface', async () => {
    // A floor, asserted so the rule check below cannot silently cover less.
    expect((await served()).length).toBeGreaterThanOrEqual(22);
  });

  it('meets the fleet annotation rules, every tool open-world (all call api.appstoreconnect.apple.com)', async () => {
    expect(annotationProblems(await served(), { requireOpenWorld: true })).toEqual([]);
  });

  it('classifies each write by the inverse test', async () => {
    const writes = Object.fromEntries(
      (await served())
        .filter((t) => t.annotations?.readOnlyHint === false)
        .map((t) => [t.name, t.annotations?.destructiveHint]),
    );
    expect(writes).toEqual({
      // Emails a real person — no inverse can un-send it.
      invite_beta_tester: true,
      invite_user: true,
      // Permanent removal from the team.
      delete_beta_tester: true,
      // Grants testers the group's builds, which can trigger TestFlight's invite email.
      add_testers_to_beta_group: true,
      // Revokes the testers' access to the group's builds; re-adding them can
      // re-send TestFlight's invite, so there is no clean inverse.
      remove_testers_from_beta_group: true,
      // Hands the build to Apple's review — reaches another party.
      submit_build_for_beta_review: true,
      // Public on the App Store; nothing here deletes a response.
      respond_to_review: true,
    });
  });
});
