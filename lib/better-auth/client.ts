import { createAuthClient } from "better-auth/react";

// Same-origin client: requests go to /api/auth/* on this deployment, so
// preview and production each talk to their own auth route.
export const authClient = createAuthClient();
