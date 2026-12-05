/**
 * Context-group hints, published on each tool as `_meta.mint` (the mcp-host
 * context-groups contract, held in `@chrischall/mcp-utils/mint`).
 *
 * App Store Connect answers one of the three group questions: "what's new" —
 * new customer reviews (`list_customer_reviews`, canonical). Nothing here has a
 * due date or a calendar, so there is no `whats-due` or `whats-on` read.
 */
import { mintMeta } from '@chrischall/mcp-utils/mint';

/** `_meta` for an App Store Connect tool: every tool here is in the `work` domain. */
export const workMeta = mintMeta('work');
