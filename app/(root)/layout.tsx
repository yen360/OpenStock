import Header from "@/components/Header";
import { auth } from "@/lib/better-auth/auth";
import { headers } from "next/headers";
import Link from "next/link";
import Footer from "@/components/Footer";

const Layout = async ({ children }: { children: React.ReactNode }) => {
    const session = await auth.api.getSession({ headers: await headers() });

    const user = session?.user
        ? { id: session.user.id, name: session.user.name, email: session.user.email }
        : null;

    return (
        <main className="min-h-screen text-gray-400">
            {user ? <Header user={user} /> : (
                <header className="container flex items-center justify-between py-5">
                    <Link href="/" className="text-xl font-bold text-white">OpenStock</Link>
                    <nav className="flex gap-4 text-sm">
                        <a href="/sign-in" className="hover:text-white">Sign in</a>
                        <a href="/sign-up" className="hover:text-white">Create free account</a>
                    </nav>
                </header>
            )}

            <div className="container py-10">
                {children}
            </div>

            <Footer />
        </main>
    )
}
export default Layout
