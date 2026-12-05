import { describe, it, expect, vi, afterEach } from 'vitest';
import { UNTRUSTED_CONTENT_RULE } from '@chrischall/mcp-utils';
import { createTestHarness, expectMintHintContract, listRegisteredTools, mintHintReport, textOf, type ListedTool } from '@chrischall/mcp-utils/test';
import { client } from '../src/client.js';
import { registerAppTools } from '../src/tools/apps.js';
import { registerTestFlightTools } from '../src/tools/testflight.js';
import { registerReviewTools } from '../src/tools/reviews.js';
import { registerSalesTools } from '../src/tools/sales.js';
import { registerUserTools } from '../src/tools/users.js';
import { registerHealthcheckTools } from '../src/tools/health.js';
import { buildAppDirectory, loadAppDirectory, APP_LIST_TIMEOUT_MS, type AppDirectory } from '../src/tools/app-labels.js';

/** A served tool, with the schema and hint fields these tests read. */
type Listed = ListedTool & {
  inputSchema: { properties: Record<string, any> };
  _meta?: { mint?: Record<string, any> };
};

function register(apps: AppDirectory | null) {
  return (server: Parameters<typeof registerAppTools>[0]) => {
    registerAppTools(server);
    registerTestFlightTools(server);
    registerReviewTools(server, apps);
    registerSalesTools(server);
    registerUserTools(server);
    registerHealthcheckTools(server, { request: async () => ({}) } as never, () => undefined);
  };
}

async function served(apps: AppDirectory | null = null): Promise<Listed[]> {
  return (await listRegisteredTools(register(apps))) as Listed[];
}

const APPS = buildAppDirectory([
  { id: '111', name: 'Pocket Planner' },
  { id: '222', name: 'Tide Tables' },
])!;

afterEach(() => vi.restoreAllMocks());

describe('_meta.mint hints', () => {
  it('every tool except the healthcheck carries a valid work-domain hint', async () => {
    expectMintHintContract(await served(APPS), { prefix: 'asc', domain: 'work' });
  });

  it('groups the tools by intent; the one canonical read is new customer reviews', async () => {
    const report = mintHintReport(await served(APPS), { prefix: 'asc', domain: 'work' });
    // Nothing here is due or on a calendar, so the only canonical read is "what's new" in reviews.
    expect(report.canonical).toEqual(['list_customer_reviews']);
    expect(report.byIntent).toEqual({
      lookup: [
        'list_apps', 'get_app', 'list_app_store_versions', 'get_app_infos', 'get_build', 'list_beta_groups',
        'list_beta_testers', 'get_customer_review', 'download_sales_report', 'download_finance_report',
        'list_users', 'list_user_invitations',
      ],
      'whats-new': ['list_builds', 'list_customer_reviews'],
      send: ['invite_beta_tester', 'respond_to_review', 'invite_user'],
      change: ['delete_beta_tester', 'add_testers_to_beta_group', 'remove_testers_from_beta_group', 'submit_build_for_beta_review'],
    });
  });

  it('gives the canonical review read its subject, a brief view and the everyday words', async () => {
    const t = (await served(APPS)).find((x) => x.name === 'list_customer_reviews')!;
    expect(t._meta!.mint).toEqual({
      domain: 'work',
      intent: 'whats-new',
      canonical: true,
      subject: 'appId',
      aliases: ['app reviews', 'reviews', 'ratings', 'stars', 'app store', 'customer feedback'],
    });
    expect(t.inputSchema.properties.view.enum).toEqual(['full', 'brief']);
  });
});

describe('app names on the review read’s appId', () => {
  it('publishes the app names as an enum, each app once, never the ids', async () => {
    const p = (await served(APPS)).find((t) => t.name === 'list_customer_reviews')!.inputSchema.properties.appId;
    expect(p.enum).toEqual(['Pocket Planner', 'Tide Tables']);
    expect(p.description).toMatch(/by name/);
  });

  it('keeps the plain id property, with no enum, when the apps could not be listed', async () => {
    const p = (await served(null)).find((t) => t.name === 'list_customer_reviews')!.inputSchema.properties.appId;
    expect(p).not.toHaveProperty('enum');
    expect(p.type).toBe('string');
  });

  it('disambiguates two apps with one name by id', () => {
    const d = buildAppDirectory([{ id: '1', name: 'Same' }, { id: '2', name: 'Same' }])!;
    expect(d.labels).toEqual(['Same (1)', 'Same (2)']);
    expect(d.resolve('same (2)')).toBe('2');
  });

  it('answers null for an account with no apps (never an empty enum)', () => {
    expect(buildAppDirectory([])).toBeNull();
  });

  it('resolves a name (any case) to its id, passes a raw id through, refuses anything else naming the apps', () => {
    expect(APPS.resolve(' pocket planner ')).toBe('111');
    expect(APPS.resolve('333')).toBe('333');
    expect(() => APPS.resolve('Nope')).toThrow(/Unknown app "Nope"\. Known: Pocket Planner, Tide Tables\./);
  });

  it('loads the directory from one page of /v1/apps', async () => {
    const spy = vi.spyOn(client, 'request').mockResolvedValueOnce({
      data: [{ type: 'apps', id: '111', attributes: { name: 'Pocket Planner' } }, { type: 'apps', id: '9', attributes: {} }],
    } as never);
    const d = await loadAppDirectory();
    expect(spy).toHaveBeenCalledWith('GET', '/v1/apps', undefined, { limit: 200, 'fields[apps]': 'name' });
    expect(d!.labels).toEqual(['Pocket Planner', '9']);
  });

  it('answers null when the listing fails or outlasts its bound', async () => {
    vi.spyOn(client, 'request').mockRejectedValueOnce(new Error('credential incomplete'));
    expect(await loadAppDirectory()).toBeNull();
    vi.spyOn(client, 'request').mockReturnValueOnce(new Promise(() => {}) as never);
    expect(await loadAppDirectory(10)).toBeNull();
    expect(APP_LIST_TIMEOUT_MS).toBe(5_000);
  });

  it('a call by name reads that app’s reviews', async () => {
    const spy = vi.spyOn(client, 'request').mockResolvedValueOnce({ data: [] } as never);
    const h = await createTestHarness(register(APPS));
    try {
      await h.callTool('list_customer_reviews', { appId: 'Tide Tables' });
    } finally {
      await h.close();
    }
    expect(spy.mock.calls[0]![1]).toBe('/v1/apps/222/customerReviews');
  });

  it('refuses an unknown name as a tool error', async () => {
    const h = await createTestHarness(register(APPS));
    try {
      const r = await h.callTool('list_customer_reviews', { appId: 'Nope' });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toMatch(/Unknown app "Nope"/);
    } finally {
      await h.close();
    }
  });
});

describe('view: brief on list_customer_reviews', () => {
  const review = (id: string, attrs: Record<string, unknown>) => ({ type: 'customerReviews', id, attributes: attrs });

  async function brief(response: unknown, args: Record<string, unknown> = {}) {
    vi.spyOn(client, 'request').mockResolvedValueOnce(response as never);
    const h = await createTestHarness(register(APPS));
    try {
      return JSON.parse(textOf(await h.callTool('list_customer_reviews', { appId: '111', view: 'brief', ...args })));
    } finally {
      await h.close();
    }
  }

  it('answers one line per review inside the untrusted-data envelope', async () => {
    const body = await brief({
      data: [
        review('r1', { rating: 5, title: 'Great', createdDate: '2026-11-01T10:00:00-07:00', territory: 'USA' }),
        review('r2', { rating: 2, title: null, createdDate: null, territory: 'GBR' }),
      ],
    });
    expect(Object.keys(body)).toEqual(['untrusted_content', 'note', 'data']);
    expect(body.untrusted_content).toBe(true);
    expect(body.note).toContain(UNTRUSTED_CONTENT_RULE);
    expect(body.data).toEqual([
      'Great — 2026-11-01 — 5 stars, USA',
      '(no title) — no date — 2 stars, GBR',
    ]);
  });

  it('puts the review date in the date slot as YYYY-MM-DD in the user’s zone, not Apple’s raw timestamp', async () => {
    vi.stubEnv('MCP_USER_TZ', 'Asia/Tokyo');
    try {
      const body = await brief({ data: [review('r1', { rating: 4, title: 'Late', createdDate: '2026-11-01T20:00:00-07:00', territory: 'JPN' })] });
      // 20:00 in California is the next morning in Tokyo.
      expect(body.data).toEqual(['Late — 2026-11-02 — 4 stars, JPN']);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('flattens a multi-line or control-character title onto one line', async () => {
    const body = await brief({ data: [review('r1', { rating: 3, title: 'Two\nlines\u0007 here', createdDate: '2026-11-01', territory: 'USA' })] });
    expect(body.data).toEqual(['Two lines here — 2026-11-01 — 3 stars, USA']);
  });

  it('caps every line at 120 characters, trimming the title', async () => {
    const body = await brief({ data: [review('r1', { rating: 1, title: 'x'.repeat(300), createdDate: '2026-11-01', territory: 'USA' })] });
    expect(body.data[0].length).toBeLessThanOrEqual(120);
    expect(body.data[0]).toMatch(/… — 2026-11-01 — 1 star, USA$/);
  });

  it('escapes a title that starts with "-- " or "\\" with one leading backslash', async () => {
    const body = await brief({
      data: [
        review('r1', { rating: 1, title: '-- none', createdDate: '2026-11-01', territory: 'USA' }),
        review('r2', { rating: 2, title: '\\back', createdDate: '2026-11-01', territory: 'USA' }),
        review('r3', { rating: 3, title: '--dash', createdDate: '2026-11-01', territory: 'USA' }),
        // A bare `--` would read `-- — …` once the date follows: a note to the gateway.
        review('r4', { rating: 4, title: '--', createdDate: '2026-11-01', territory: 'USA' }),
      ],
    });
    expect(body.data).toEqual([
      '\\-- none — 2026-11-01 — 1 star, USA',
      '\\\\back — 2026-11-01 — 2 stars, USA',
      '--dash — 2026-11-01 — 3 stars, USA',
      '\\-- — 2026-11-01 — 4 stars, USA',
    ]);
  });

  it('cuts the line as a whole when the tail alone would overflow, title first', async () => {
    const body = await brief({ data: [review('r1', { rating: 5, title: 'Great app', createdDate: '2026-11-01', territory: 'T'.repeat(200) })] });
    expect(body.data[0].length).toBeLessThanOrEqual(120);
    expect(body.data[0]).toMatch(/^Great app — 2026-11-01 — 5 stars, T+…$/);
  });

  it('says "-- none" for no reviews', async () => {
    expect((await brief({ data: [] })).data).toEqual(['-- none']);
  });

  it('says "-- more" when the page is partial', async () => {
    const body = await brief(
      { data: [review('r1', { rating: 4, title: 'Ok', createdDate: '2026-11-01', territory: 'USA' })], links: { next: 'https://api.appstoreconnect.apple.com/v1/apps/111/customerReviews?cursor=x' } },
      { limit: 1 },
    );
    expect(body.data).toEqual(['Ok — 2026-11-01 — 4 stars, USA', '-- more']);
  });

  it('leaves the full view unchanged', async () => {
    vi.spyOn(client, 'request').mockResolvedValueOnce({ data: [review('r1', { rating: 5, title: 'Great', body: 'b', createdDate: '2026-11-01', territory: 'USA' })] } as never);
    const h = await createTestHarness(register(APPS));
    try {
      const body = JSON.parse(textOf(await h.callTool('list_customer_reviews', { appId: '111' })));
      expect(body.untrusted_content).toBe(true);
      expect(body.reviews[0]).toMatchObject({ id: 'r1', title: 'Great' });
    } finally {
      await h.close();
    }
  });
});
