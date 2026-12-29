import { NextRequest, NextResponse } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

// Only private pages require a session cookie here; the pages themselves
// re-check the real session server-side. Everything else (landing, auth,
// about/help/terms, stock pages) is public.
export async function middleware(request: NextRequest) {
    const sessionCookie = getSessionCookie(request);

    if (!sessionCookie) {
        return NextResponse.redirect(new URL('/sign-in', request.url));
    }

    return NextResponse.next();
}

export const config = {
    matcher: ['/watchlist/:path*'],
};
