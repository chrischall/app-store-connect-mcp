import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { client } from '../src/client.js';
import { listUsers, listUserInvitations } from '../src/tools/users.js';
import { writeHarness, type WritePreview } from './helpers.js';
import { confirmPreview, callConfirmed, textOf } from '@chrischall/mcp-utils/test';

describe('users tools', () => {
  let reqSpy: MockInstance<typeof client.request>;

  beforeEach(() => {
    reqSpy = vi.spyOn(client, 'request');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('listUsers: GET /v1/users with role filter passed as array', async () => {
    reqSpy.mockResolvedValueOnce({
      data: [
        {
          type: 'users',
          id: 'u1',
          attributes: { username: 'a@b.com', firstName: 'A', lastName: 'B', roles: ['ADMIN'], allAppsVisible: true, provisioningAllowed: true },
        },
      ],
    } as never);
    const result = await listUsers({ roles: ['ADMIN', 'DEVELOPER'] });
    expect(reqSpy).toHaveBeenCalledWith('GET', '/v1/users', undefined, {
      limit: 100,
      'filter[username]': undefined,
      'filter[roles]': ['ADMIN', 'DEVELOPER'],
    });
    const parsed = JSON.parse(textOf(result));
    expect(parsed.users[0].roles).toEqual(['ADMIN']);
  });

  it('listUserInvitations: GET /v1/userInvitations', async () => {
    reqSpy.mockResolvedValueOnce({ data: [] } as never);
    await listUserInvitations({ email: 'x@y.com' });
    expect(reqSpy).toHaveBeenCalledWith('GET', '/v1/userInvitations', undefined, {
      limit: 100,
      'filter[email]': 'x@y.com',
    });
  });

  it('inviteUser: sends allAppsVisible=true when explicitly requested', async () => {
    reqSpy.mockResolvedValueOnce({
      data: {
        type: 'userInvitations',
        id: 'i1',
        attributes: { email: 'a@b.com', firstName: 'A', lastName: 'B', roles: ['DEVELOPER'], allAppsVisible: true, provisioningAllowed: false },
      },
    } as never);
    const harness = await writeHarness();
    try {
      await callConfirmed(harness, 'invite_user', { email: 'a@b.com', firstName: 'A', lastName: 'B', roles: ['DEVELOPER'], allAppsVisible: true });
    } finally {
      await harness.close();
    }
    expect(reqSpy).toHaveBeenCalledTimes(1);
    expect(reqSpy).toHaveBeenCalledWith('POST', '/v1/userInvitations', {
      data: {
        type: 'userInvitations',
        attributes: {
          email: 'a@b.com',
          firstName: 'A',
          lastName: 'B',
          roles: ['DEVELOPER'],
          allAppsVisible: true,
          provisioningAllowed: false,
        },
      },
    });
  });

  it('inviteUser: defaults allAppsVisible=false when visibleAppIds provided, attaches relationship', async () => {
    reqSpy.mockResolvedValueOnce({
      data: {
        type: 'userInvitations',
        id: 'i2',
        attributes: { email: 'a@b.com', firstName: 'A', lastName: 'B', roles: ['APP_MANAGER'], allAppsVisible: false, provisioningAllowed: false },
      },
    } as never);
    const harness = await writeHarness();
    try {
      await callConfirmed(harness, 'invite_user', {
        email: 'a@b.com',
        firstName: 'A',
        lastName: 'B',
        roles: ['APP_MANAGER'],
        visibleAppIds: ['app1', 'app2'],
      });
    } finally {
      await harness.close();
    }
    expect(reqSpy).toHaveBeenCalledTimes(1);
    expect(reqSpy).toHaveBeenCalledWith('POST', '/v1/userInvitations', {
      data: {
        type: 'userInvitations',
        attributes: {
          email: 'a@b.com',
          firstName: 'A',
          lastName: 'B',
          roles: ['APP_MANAGER'],
          allAppsVisible: false,
          provisioningAllowed: false,
        },
        relationships: {
          visibleApps: { data: [{ id: 'app1', type: 'apps' }, { id: 'app2', type: 'apps' }] },
        },
      },
    });
  });

  it.each([
    ['neither allAppsVisible nor visibleAppIds (no silent all-apps default)', {}, /allAppsVisible.*visibleAppIds/],
    ['an empty visibleAppIds', { visibleAppIds: [] }, /visibleAppIds/],
    ['allAppsVisible:true together with visibleAppIds', { allAppsVisible: true, visibleAppIds: ['app1'] }, /allAppsVisible.*visibleAppIds/],
    ['allAppsVisible:false without visibleAppIds (an invite that sees no apps)', { allAppsVisible: false }, /allAppsVisible.*visibleAppIds/],
  ])('inviteUser: rejects %s before any preview or request', async (_label, extra, message) => {
    const harness = await writeHarness();
    try {
      const result = await harness.callTool('invite_user', { email: 'a@b.com', firstName: 'A', lastName: 'B', roles: ['DEVELOPER'], ...extra });
      expect(result.isError).toBe(true);
      const text = (result.content as Array<{ type: string; text: string }>).map((c) => c.text).join('\n');
      expect(text).toMatch(message);
      expect(text).not.toMatch(/confirmToken/);
    } finally {
      await harness.close();
    }
    expect(reqSpy).not.toHaveBeenCalled();
  });

  it('inviteUser: phase 1 returns the preview and makes NO network call', async () => {
    const harness = await writeHarness();
    try {
      const body = await confirmPreview(harness, 'invite_user', { email: 'a@b.com', firstName: 'A', lastName: 'B', roles: ['ADMIN'], allAppsVisible: true });
      expect(reqSpy).not.toHaveBeenCalled();
      expect((body.preview as WritePreview).method).toBe('POST');
      expect((body.preview as WritePreview).path).toBe('/v1/userInvitations');
      expect((body.preview as WritePreview).action).toMatch(/ADMIN/);
      expect((body.preview as WritePreview).willSend.data.attributes.roles).toEqual(['ADMIN']);
    } finally {
      await harness.close();
    }
  });
});
