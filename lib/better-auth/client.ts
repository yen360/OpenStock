import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "@/lib/better-auth/auth";

// Same-origin client: requests go to /api/auth/* on this deployment, so
// preview and production each talk to their own auth route.
export const authClient = createAuthClient({
    plugins: [inferAdditionalFields<typeof auth>()],
});
