import { headers } from 'next/headers';
import { auth } from '@/lib/better-auth/auth';

/**
 * Returns the signed-in user's ID from the server session, or throws.
 *
 * This is the only source of identity server actions may use: never accept a
 * user ID from the browser. Call it outside any try/catch that turns errors
 * into empty results, so a missing session is not mistaken for "no data".
 */
export async function requireUserId(): Promise<string> {
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;

    if (!userId) {
        throw new Error('Unauthorized');
    }

    return userId;
}

/** Signed-in user from the server session, or throws. */
export async function requireSessionUser() {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
        throw new Error('Unauthorized');
    }
    return session.user;
}
