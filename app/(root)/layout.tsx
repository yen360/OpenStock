import Header from "@/components/Header";
import { auth } from "@/lib/better-auth/auth";
import { headers } from "next/headers";
import Footer from "@/components/Footer";

const Layout = async ({ children }: { children: React.ReactNode }) => {
    const session = await auth.api.getSession({ headers: await headers() });

    const user = session?.user
        ? { id: session.user.id, name: session.user.name, email: session.user.email }
        : null;

    return (
        <main className="min-h-screen text-gray-400">
            {user && <Header user={user} />}

            <div className="container py-10">
                {children}
            </div>

            <Footer />
        </main>
    )
}
export default Layout
