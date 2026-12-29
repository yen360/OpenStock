import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import {Toaster} from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://my-openstock.vercel.app"),
  title: "OpenStock — free stock tracker and price alerts",
  description: "OpenStock is a free, open-source stock tracker. Build a watchlist, set price alerts, and get a weekly summary — no subscription, no ads.",
  openGraph: {
    title: "OpenStock — free stock tracker and price alerts",
    description: "Build a watchlist, set price alerts, and get a weekly summary. Free and open source.",
    url: "https://my-openstock.vercel.app",
    siteName: "OpenStock",
    images: ["/assets/images/dashboard.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "OpenStock — free stock tracker and price alerts",
    description: "Build a watchlist, set price alerts, and get a weekly summary. Free and open source.",
    images: ["/assets/images/dashboard.png"],
  },
};

export default function RootLayout({
                                       children,
                                   }: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en" className="dark">
            <body
                className={`${geistSans.variable} ${geistMono.variable} antialiased`}
            >
                {children}
                <Toaster/>
                <Analytics />
            </body>
        </html>
    );
}
