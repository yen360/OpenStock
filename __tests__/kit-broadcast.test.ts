import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { kit } from '@/lib/kit';

describe('kit.sendBroadcast (fail closed)', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        fetchMock.mockReset();
        fetchMock.mockResolvedValue({
            ok: true,
            status: 201,
            json: async () => ({ broadcast: { id: 1, status: 'draft' } }),
        });
        vi.stubGlobal('fetch', fetchMock);
        process.env.KIT_V4_API_KEY = 'test-v4-key';
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        delete process.env.KIT_V4_API_KEY;
    });

    it('refuses to broadcast without tagIds and sends nothing', async () => {
        // @ts-expect-error - deliberately calling without the required audience
        await expect(kit.sendBroadcast('Subject', '<p>hi</p>')).rejects.toThrow(/tagIds/);
        await expect(
            kit.sendBroadcast('Subject', '<p>hi</p>', { tagIds: [] }),
        ).rejects.toThrow(/tagIds/);
        await expect(
            kit.sendBroadcast('Subject', '<p>hi</p>', { tagIds: [0] }),
        ).rejects.toThrow(/tagIds/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses without a v4 API key instead of falling back to v3', async () => {
        delete process.env.KIT_V4_API_KEY;
        await expect(
            kit.sendBroadcast('Subject', '<p>hi</p>', { tagIds: [123] }),
        ).rejects.toThrow(/KIT_V4_API_KEY/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('creates a draft by default with an exact tag subscriber_filter', async () => {
        await kit.sendBroadcast('Subject', '<p>hi {{ unsubscribe_url }}</p>', { tagIds: [24061795] });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://api.kit.com/v4/broadcasts');
        expect(init.headers['X-Kit-Api-Key']).toBe('test-v4-key');
        const body = JSON.parse(init.body);
        expect(body.subscriber_filter).toEqual([
            { all: [{ type: 'tag', ids: [24061795] }] },
        ]);
        expect(body.send_at).toBeNull();
        expect(body.public).toBe(false);
    });

    it('schedules a send only when draftOnly is explicitly false', async () => {
        await kit.sendBroadcast('Subject', '<p>hi {{ unsubscribe_url }}</p>', {
            tagIds: [1, 2],
            draftOnly: false,
        });

        const body = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(body.subscriber_filter).toEqual([
            { all: [{ type: 'tag', ids: [1] }, { type: 'tag', ids: [2] }] },
        ]);
        expect(typeof body.send_at).toBe('string');
    });
});
