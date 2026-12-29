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
import {
    requestPasswordResetEmail,
    resetPasswordWithToken,
    signInWithEmail,
    signUpWithEmail,
} from '@/lib/actions/auth.actions';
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

describe('auth actions', () => {
    const signUp = {
        email: 'a@example.com',
        password: 'Passw0rd1',
        fullName: 'Test User',
        country: 'SG',
        investmentGoals: 'Growth',
        riskTolerance: 'Medium',
        preferredIndustry: 'Technology',
    };

    it('reject non-string fields before calling better-auth', async () => {
        vi.stubEnv('NODEMAILER_EMAIL', 'test@example.com');
        vi.stubEnv('NODEMAILER_PASSWORD', 'test');

        for (const field of Object.keys(signUp)) {
            await expect(signUpWithEmail({ ...signUp, [field]: operator })).resolves.toMatchObject({ success: false });
        }
        await expect(signInWithEmail(untyped({ email: operator, password: 'x' }))).resolves.toMatchObject({ success: false });
        await expect(signInWithEmail(untyped(null))).resolves.toMatchObject({ success: false });
        await expect(requestPasswordResetEmail(untyped({ email: operator }))).resolves.toMatchObject({ success: false });
        await expect(
            resetPasswordWithToken(untyped({ token: operator, newPassword: 'Passw0rd1' })),
        ).resolves.toMatchObject({ success: false });

        expect(authApi.signUpEmail).not.toHaveBeenCalled();
        expect(authApi.signInEmail).not.toHaveBeenCalled();
        expect(authApi.requestPasswordReset).not.toHaveBeenCalled();
        expect(authApi.resetPassword).not.toHaveBeenCalled();
        expect(sendEvent).not.toHaveBeenCalled();
    });

    it('still sign up with valid data', async () => {
        authApi.signUpEmail.mockResolvedValue({ user: { email: signUp.email } });
        await expect(signUpWithEmail(signUp)).resolves.toMatchObject({ success: true });
        expect(authApi.signUpEmail).toHaveBeenCalledWith({
            body: { email: signUp.email, password: signUp.password, name: signUp.fullName },
        });
        expect(sendEvent).toHaveBeenCalledTimes(1);
    });

    it('record sign-in activity against the authenticated account', async () => {
        authApi.signInEmail.mockResolvedValue({ user: { email: 'a@example.com' } });
        await expect(signInWithEmail({ email: 'A@Example.com', password: 'Passw0rd1' })).resolves.toMatchObject({
            success: true,
        });
        expect(updateOne).toHaveBeenCalledWith({ email: 'a@example.com' }, expect.anything());
    });
});
