import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { authApi, updateOne, sendEvent } = vi.hoisted(() => {
    // Read once when finnhub.actions.ts is imported
    process.env.NEXT_PUBLIC_FINNHUB_API_KEY = 'test-key';
    return {
        authApi: {
            getSession: vi.fn(),
            signUpEmail: vi.fn(),
            signInEmail: vi.fn(),
            requestPasswordReset: vi.fn(),
            resetPassword: vi.fn(),
        },
        updateOne: vi.fn(),
        sendEvent: vi.fn(),
    };
});

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/better-auth/auth', () => ({ auth: { api: authApi } }));
vi.mock('@/lib/inngest/client', () => ({ inngest: { send: sendEvent } }));
vi.mock('@/database/mongoose', () => ({
    connectToDatabase: async () => ({ connection: { db: { collection: () => ({ updateOne }) } } }),
}));

import { getStockSentimentInsights } from '@/lib/actions/adanos.actions';
import { completeOnboarding } from '@/lib/actions/onboarding.actions';
import { getCompanyProfile, getNews, getQuote, getWatchlistData, searchStocks } from '@/lib/actions/finnhub.actions';

const untyped = (value: unknown) => value as never;
const operator = { $ne: null };
const fetchMock = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fetchMock.mockImplementation(async () => new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('market data actions', () => {
    // The Inngest cron jobs call these with no request and no session.
    it('getQuote and getNews work without reading a session', async () => {
        fetchMock.mockImplementation(async (url: string) =>
            new Response(JSON.stringify(url.includes('/quote') ? { c: 101 } : []), { status: 200 }),
        );
        await expect(getQuote('AAPL')).resolves.toEqual({ c: 101 });
        await expect(getNews()).resolves.toEqual([]);
        expect(authApi.getSession).not.toHaveBeenCalled();
    });

    it('make no request for invalid symbols', async () => {
        vi.stubEnv('ADANOS_API_KEY', 'test-key');
        await expect(getQuote(untyped(operator))).resolves.toBeNull();
        await expect(getCompanyProfile(untyped(operator))).resolves.toBeNull();
        await expect(getWatchlistData(untyped(operator))).resolves.toEqual([]);
        await expect(getWatchlistData(untyped([operator, null]))).resolves.toEqual([]);
        await expect(getStockSentimentInsights(untyped(operator))).resolves.toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('getNews drops invalid symbols and caps the number of requests', async () => {
        await getNews(untyped([operator, null, 'AAPL']));
        const companyNews = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('/company-news'));
        expect(companyNews()).toHaveLength(1);

        fetchMock.mockClear();
        await getNews(Array.from({ length: 5000 }, (_, i) => `S${i}`));
        expect(companyNews()).toHaveLength(100);
    });

    it('searchStocks truncates long queries', async () => {
        await searchStocks('a'.repeat(10_000));
        expect(String(fetchMock.mock.calls[0][0]).length).toBeLessThan(300);
    });

    it('falls back to the default lookback when days is not a number', async () => {
        vi.stubEnv('ADANOS_API_KEY', 'test-key');
        await getStockSentimentInsights('TSLA', untyped(operator));
        expect(String(fetchMock.mock.calls[0][0])).toContain('days=7');
    });
});

describe('onboarding action', () => {
    const profile = {
        country: 'SG',
        investmentGoals: 'Growth',
        riskTolerance: 'Medium',
        preferredIndustry: 'Technology',
    };

    it('requires a session', async () => {
        authApi.getSession.mockResolvedValue(null);
        await expect(completeOnboarding(profile)).rejects.toThrow('Unauthorized');
        expect(sendEvent).not.toHaveBeenCalled();
    });

    it('rejects non-string fields before sending the event', async () => {
        authApi.getSession.mockResolvedValue({ user: { id: 'u1', email: 'a@example.com', name: 'Test User' } });
        for (const field of Object.keys(profile)) {
            await expect(
                completeOnboarding({ ...profile, [field]: operator } as never),
            ).rejects.toThrow();
        }
        expect(sendEvent).not.toHaveBeenCalled();
    });

    it('sends the event with identity from the session, not the browser', async () => {
        authApi.getSession.mockResolvedValue({ user: { id: 'u1', email: 'a@example.com', name: 'Test User' } });
        await expect(completeOnboarding(profile)).resolves.toMatchObject({ success: true });
        expect(sendEvent).toHaveBeenCalledWith({
            id: 'app/user.created/u1',
            name: 'app/user.created',
            data: { email: 'a@example.com', name: 'Test User', ...profile },
        });
    });
});
