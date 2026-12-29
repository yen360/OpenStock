'use client';

import Script from 'next/script';
import { useEffect, useRef } from 'react';

declare global {
    interface Window {
        turnstile?: {
            render: (el: HTMLElement, opts: Record<string, unknown>) => string;
            remove: (id: string) => void;
        };
    }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

// Renders nothing until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set, so the
// forms keep working before the Cloudflare widget exists.
export default function TurnstileWidget({ onToken }: { onToken: (token: string) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    const widgetId = useRef<string | null>(null);

    useEffect(() => {
        if (!SITE_KEY) return;
        let cancelled = false;
        const tryRender = () => {
            if (cancelled || !ref.current || !window.turnstile || widgetId.current) return;
            widgetId.current = window.turnstile.render(ref.current, {
                sitekey: SITE_KEY,
                callback: onToken,
                'expired-callback': () => onToken(''),
                'error-callback': () => onToken(''),
            });
        };
        const timer = setInterval(() => {
            tryRender();
            if (widgetId.current) clearInterval(timer);
        }, 200);
        return () => {
            cancelled = true;
            clearInterval(timer);
            if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
            widgetId.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!SITE_KEY) return null;

    return (
        <>
            <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="lazyOnload" />
            <div ref={ref} className="flex justify-center" />
        </>
    );
}
