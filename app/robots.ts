import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: ['/', '/about', '/help', '/terms', '/sign-in', '/sign-up'],
            disallow: ['/watchlist', '/api/'],
        },
        sitemap: 'https://my-openstock.vercel.app/sitemap.xml',
    };
}
