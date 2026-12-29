import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
    const base = 'https://my-openstock.vercel.app';
    return ['', '/about', '/help', '/terms', '/sign-in', '/sign-up'].map((path) => ({
        url: `${base}${path}`,
        changeFrequency: 'weekly' as const,
        priority: path === '' ? 1 : 0.5,
    }));
}
