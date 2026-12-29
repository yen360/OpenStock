import Image from 'next/image';
import Link from 'next/link';

const FEATURES = [
    {
        title: 'Watchlists that follow you',
        text: 'Track the stocks you care about with live prices, day ranges and company profiles in one place.',
    },
    {
        title: 'Price alerts',
        text: 'Set upper and lower price alerts and get notified when a stock crosses your level.',
    },
    {
        title: 'Market overview',
        text: 'Heatmaps, market quotes and top stories to see what is moving before you act.',
    },
    {
        title: 'Weekly summary',
        text: 'A short weekly email on your watchlist — opt in when you sign up, unsubscribe anytime.',
    },
];

export default function Landing() {
    return (
        <div className="mx-auto max-w-5xl px-4 py-16 text-center">
            <h1 className="text-4xl font-bold text-white md:text-5xl">
                Track stocks, set alerts, stay informed.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg text-gray-400">
                OpenStock is a free, open-source stock tracker. Build a watchlist,
                get price alerts, and read a weekly summary — no subscription,
                no ads, no selling your data.
            </p>
            <div className="mt-8 flex justify-center gap-4">
                <Link href="/sign-up" className="yellow-btn px-6 py-3">
                    Create free account
                </Link>
                <Link
                    href="/sign-in"
                    className="rounded-full border border-gray-700 px-6 py-3 text-gray-200 hover:border-gray-500"
                >
                    Sign in
                </Link>
            </div>
            <div className="mt-14 overflow-hidden rounded-2xl border border-gray-800">
                <Image
                    src="/assets/images/dashboard.png"
                    alt="OpenStock dashboard with market overview and stock heatmap"
                    width={1600}
                    height={900}
                    className="w-full"
                    priority
                />
            </div>
            <div className="mt-14 grid gap-6 text-left md:grid-cols-2">
                {FEATURES.map((feature) => (
                    <div key={feature.title} className="rounded-2xl border border-gray-800 p-6">
                        <h2 className="text-xl font-semibold text-white">{feature.title}</h2>
                        <p className="mt-2 text-gray-400">{feature.text}</p>
                    </div>
                ))}
            </div>
            <p className="mt-14 text-sm text-gray-500">
                OpenStock is for information only and is not financial advice.
                Market data may be delayed. Source code is available under the
                AGPL on{' '}
                <a
                    href="https://github.com/yen360/OpenStock"
                    className="underline hover:text-gray-300"
                >
                    GitHub
                </a>
                .
            </p>
        </div>
    );
}
