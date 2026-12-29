import { beforeEach, describe, expect, it, vi } from 'vitest';

type Doc = Record<string, unknown>;

// In-memory collections that really apply the query filter, so these tests fail
// if an action stops filtering by the session user.
const db = vi.hoisted(() => {
    const matches = (doc: Record<string, unknown>, filter: Record<string, unknown>) =>
        Object.entries(filter).every(([key, expected]) => {
            if (expected !== null && typeof expected === 'object') {
                const { $gt, ...unknownOperators } = expected as { $gt?: Date };
                if (!$gt || Object.keys(unknownOperators).length > 0) {
                    throw new Error(`Unexpected operator object in query: ${key}`);
                }
                return (doc[key] as Date) > $gt;
            }
            return doc[key] === expected;
        });
    return { alerts: [] as Record<string, unknown>[], watchlist: [] as Record<string, unknown>[], matches };
});

const { getSession, connectToDatabase, alertModel, watchlistModel } = vi.hoisted(() => {
    const removeFirst = (docs: Record<string, unknown>[], filter: Record<string, unknown>) => {
        const index = docs.findIndex((doc) => db.matches(doc, filter));
        return index === -1 ? null : docs.splice(index, 1)[0];
    };
    return {
        getSession: vi.fn(),
        connectToDatabase: vi.fn(),
        alertModel: {
            create: vi.fn(async (doc: Record<string, unknown>) => {
                db.alerts.push(doc);
                return doc;
            }),
            find: vi.fn((filter: Record<string, unknown>) => ({
                sort: async () => db.alerts.filter((doc) => db.matches(doc, filter)),
            })),
            countDocuments: vi.fn(
                async (filter: Record<string, unknown>) => db.alerts.filter((doc) => db.matches(doc, filter)).length,
            ),
            findOneAndDelete: vi.fn(async (filter: Record<string, unknown>) => removeFirst(db.alerts, filter)),
        },
        watchlistModel: {
            exists: vi.fn(
                async (filter: Record<string, unknown>) => db.watchlist.find((doc) => db.matches(doc, filter)) ?? null,
            ),
            countDocuments: vi.fn(
                async (filter: Record<string, unknown>) => db.watchlist.filter((doc) => db.matches(doc, filter)).length,
            ),
            find: vi.fn((filter: Record<string, unknown>) => ({
                sort: async () => db.watchlist.filter((doc) => db.matches(doc, filter)),
            })),
            findOne: vi.fn(
                async (filter: Record<string, unknown>) => db.watchlist.find((doc) => db.matches(doc, filter)) ?? null,
            ),
            findOneAndUpdate: vi.fn(async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
                removeFirst(db.watchlist, filter);
                db.watchlist.push(update);
                return update;
            }),
            findOneAndDelete: vi.fn(async (filter: Record<string, unknown>) => removeFirst(db.watchlist, filter)),
        },
    };
});

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/better-auth/auth', () => ({ auth: { api: { getSession } } }));
vi.mock('@/database/mongoose', () => ({ connectToDatabase }));
vi.mock('@/database/models/alert.model', () => ({ Alert: alertModel }));
vi.mock('@/database/models/watchlist.model', () => ({ Watchlist: watchlistModel }));

import { createAlert, deleteAlert, getUserAlerts } from '@/lib/actions/alert.actions';
import {
    addToWatchlist,
    getUserWatchlist,
    isStockInWatchlist,
    removeFromWatchlist,
} from '@/lib/actions/watchlist.actions';

const USER_A = 'user-a';
const USER_B = 'user-b';
const ALERT_A = 'a'.repeat(24);
const ALERT_B = 'b'.repeat(24);
const FUTURE = new Date(Date.now() + 86_400_000);

const signInAs = (id: string) => getSession.mockResolvedValue({ user: { id } });
const signOut = () => getSession.mockResolvedValue(null);

// Server actions receive whatever the client sends, whatever the types say.
const untyped = (value: unknown) => value as never;

const validAlert = { symbol: 'AAPL', targetPrice: 200, condition: 'ABOVE' as const };
const activeAlert = (doc: Doc): Doc => ({ active: true, triggered: false, expiresAt: FUTURE, ...doc });

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.alerts.length = 0;
    db.watchlist.length = 0;
    db.alerts.push(
        activeAlert({ _id: ALERT_A, userId: USER_A, symbol: 'AAPL' }),
        activeAlert({ _id: ALERT_B, userId: USER_B, symbol: 'TSLA' }),
    );
    db.watchlist.push({ userId: USER_A, symbol: 'AAPL' }, { userId: USER_B, symbol: 'TSLA' });
    signInAs(USER_A);
});

describe('without a session', () => {
    const calls: [string, () => Promise<unknown>][] = [
        ['addToWatchlist', () => addToWatchlist('AAPL', 'Apple')],
        ['removeFromWatchlist', () => removeFromWatchlist('AAPL')],
        ['getUserWatchlist', () => getUserWatchlist()],
        ['isStockInWatchlist', () => isStockInWatchlist('AAPL')],
        ['createAlert', () => createAlert(validAlert)],
        ['getUserAlerts', () => getUserAlerts()],
        ['deleteAlert', () => deleteAlert(ALERT_A)],
    ];

    it.each(calls)('%s rejects and never touches the database', async (_name, call) => {
        signOut();
        await expect(call()).rejects.toThrow('Unauthorized');
        expect(connectToDatabase).not.toHaveBeenCalled();
        expect(db.alerts).toHaveLength(2);
        expect(db.watchlist).toHaveLength(2);
    });

    it('rejects a session that has no user ID', async () => {
        getSession.mockResolvedValue({ user: {} });
        await expect(getUserAlerts()).rejects.toThrow('Unauthorized');
    });
});

describe('ownership', () => {
    it("only returns the session user's alerts and watchlist", async () => {
        await expect(getUserAlerts()).resolves.toMatchObject([{ _id: ALERT_A }]);
        await expect(getUserWatchlist()).resolves.toEqual([{ userId: USER_A, symbol: 'AAPL' }]);
    });

    it('ignores a user ID passed by an old or malicious client', async () => {
        const alerts = await (getUserAlerts as (userId: string) => Promise<Doc[]>)(USER_B);
        const watchlist = await (getUserWatchlist as (userId: string) => Promise<Doc[]>)(USER_B);
        expect(alerts.map((alert) => alert.userId)).toEqual([USER_A]);
        expect(watchlist.map((item) => item.userId)).toEqual([USER_A]);
    });

    it("cannot delete another user's alert", async () => {
        await expect(deleteAlert(ALERT_B)).rejects.toThrow('Alert not found');
        expect(db.alerts.map((alert) => alert._id)).toEqual([ALERT_A, ALERT_B]);
    });

    it('can delete its own alert', async () => {
        await expect(deleteAlert(ALERT_A)).resolves.toEqual({ success: true });
        expect(db.alerts.map((alert) => alert._id)).toEqual([ALERT_B]);
    });

    it("cannot see or remove another user's watchlist item", async () => {
        await expect(isStockInWatchlist('TSLA')).resolves.toBe(false);
        await removeFromWatchlist('TSLA');
        expect(db.watchlist).toContainEqual({ userId: USER_B, symbol: 'TSLA' });
    });

    it('adds and removes items for the session user', async () => {
        await addToWatchlist('msft', 'Microsoft');
        expect(db.watchlist).toContainEqual(
            expect.objectContaining({ userId: USER_A, symbol: 'MSFT', company: 'Microsoft' }),
        );
        await expect(isStockInWatchlist('MSFT')).resolves.toBe(true);
        await removeFromWatchlist('msft');
        await expect(isStockInWatchlist('MSFT')).resolves.toBe(false);
    });

    it('stores the session user on a new alert even if params claim another', async () => {
        await createAlert(untyped({ ...validAlert, userId: USER_B, triggered: true, _id: ALERT_B }));
        const created = alertModel.create.mock.calls[0][0];
        expect(created).toMatchObject({ userId: USER_A, symbol: 'AAPL', targetPrice: 200, condition: 'ABOVE' });
        expect(created).not.toHaveProperty('triggered');
        expect(created).not.toHaveProperty('_id');
    });
});

describe('argument validation', () => {
    const operator = { $ne: null };

    it.each([
        ['addToWatchlist symbol', () => addToWatchlist(untyped(operator), 'Apple')],
        ['addToWatchlist company', () => addToWatchlist('AAPL', untyped(operator))],
        ['removeFromWatchlist', () => removeFromWatchlist(untyped(operator))],
        ['isStockInWatchlist', () => isStockInWatchlist(untyped(operator))],
        ['deleteAlert', () => deleteAlert(untyped(operator))],
        ['createAlert symbol', () => createAlert({ ...validAlert, symbol: untyped(operator) })],
        ['createAlert targetPrice', () => createAlert({ ...validAlert, targetPrice: untyped({ $gt: 0 }) })],
        ['createAlert condition', () => createAlert({ ...validAlert, condition: untyped(operator) })],
        ['createAlert notifyEmail', () => createAlert({ ...validAlert, notifyEmail: untyped(operator) })],
        [
            'createAlert telegramChatId',
            () => createAlert({ ...validAlert, notifyTelegram: true, telegramChatId: untyped(operator) }),
        ],
    ] as [string, () => Promise<unknown>][])('rejects an operator object: %s', async (_name, call) => {
        await expect(call()).rejects.toThrow(/^Invalid /);
        expect(connectToDatabase).not.toHaveBeenCalled();
    });

    it.each([undefined, null, '', 'abc', 'twelve-chars', 123, [ALERT_A], 'z'.repeat(24)])(
        'rejects alert ID %j',
        async (alertId) => {
            await expect(deleteAlert(untyped(alertId))).rejects.toThrow('Invalid alert ID');
            expect(alertModel.findOneAndDelete).not.toHaveBeenCalled();
        },
    );

    it.each([0, -1, NaN, Infinity, '200', null, undefined])('rejects target price %s', async (targetPrice) => {
        await expect(createAlert({ ...validAlert, targetPrice: untyped(targetPrice) })).rejects.toThrow(
            'Invalid target price',
        );
        expect(alertModel.create).not.toHaveBeenCalled();
    });

    it.each(['above', 'EQUALS', '', undefined])('rejects condition %j', async (condition) => {
        await expect(createAlert({ ...validAlert, condition: untyped(condition) })).rejects.toThrow(
            'Invalid condition',
        );
    });

    it.each([undefined, null, 'AAPL', [validAlert]])('rejects createAlert params %j', async (params) => {
        await expect(createAlert(untyped(params))).rejects.toThrow('Invalid');
        expect(alertModel.create).not.toHaveBeenCalled();
    });

    it.each(['', '   ', '<script>', 'AAPL TSLA', '$where', 'A'.repeat(65)])(
        'rejects malformed symbol %j',
        async (symbol) => {
            await expect(addToWatchlist(symbol, 'Company')).rejects.toThrow('Invalid symbol');
            await expect(createAlert({ ...validAlert, symbol })).rejects.toThrow('Invalid symbol');
        },
    );

    // The stock page passes its route param, which Next.js leaves URL-encoded.
    it.each(['BRK.B', 'BF-B', '2330.TW', '^GSPC', 'BINANCE:BTCUSDT', 'BINANCE%3ABTCUSDT', '%5EGSPC', 'M%26M.NS'])(
        'accepts symbol %s',
        async (symbol) => {
            await addToWatchlist(symbol, symbol);
            await expect(isStockInWatchlist(symbol)).resolves.toBe(true);
        },
    );

    it('can still remove an item saved before symbols were validated', async () => {
        db.watchlist.push({ userId: USER_A, symbol: "ODD 'SYMBOL'" });
        await removeFromWatchlist("ODD 'SYMBOL'");
        expect(db.watchlist).toHaveLength(2);
    });
});

describe('limits', () => {
    it('stops new alerts at the active limit, ignoring triggered ones and other users', async () => {
        for (let i = 0; i < 300; i++) {
            db.alerts.push(activeAlert({ userId: USER_A, triggered: true, active: false }));
            db.alerts.push(activeAlert({ userId: USER_B }));
        }
        await expect(createAlert(validAlert)).resolves.toMatchObject({ symbol: 'AAPL' });

        for (let i = 0; i < 200; i++) db.alerts.push(activeAlert({ userId: USER_A }));
        await expect(createAlert(validAlert)).rejects.toThrow('Failed to create alert');
    });

    it('stops new watchlist symbols at the limit but still updates and removes existing ones', async () => {
        for (let i = 0; i < 500; i++) db.watchlist.push({ userId: USER_A, symbol: `S${i}` });
        await expect(addToWatchlist('NEW', 'New')).rejects.toThrow('Failed to add to watchlist');
        await expect(addToWatchlist('AAPL', 'Apple')).resolves.toMatchObject({ symbol: 'AAPL' });
        await expect(removeFromWatchlist('S1')).resolves.toEqual({ success: true });
    });
});
