'use server';

import { inngest } from "@/lib/inngest/client";
import { requireSessionUser } from "@/lib/better-auth/session";
import { requireParams, requireString } from "@/lib/validation";

const MAX_FIELD_LENGTH = 200;

/**
 * Sends the welcome-email / newsletter-tagging event after sign-up.
 * Identity comes from the session, never the browser; the profile fields
 * are the only client input and are length-checked.
 */
export const completeOnboarding = async (data: {
    country: string;
    investmentGoals: string;
    riskTolerance: string;
    preferredIndustry: string;
}) => {
    const user = await requireSessionUser();
    const input = requireParams(data);
    const country = requireString(input.country, 'country', MAX_FIELD_LENGTH);
    const investmentGoals = requireString(input.investmentGoals, 'investment goals', MAX_FIELD_LENGTH);
    const riskTolerance = requireString(input.riskTolerance, 'risk tolerance', MAX_FIELD_LENGTH);
    const preferredIndustry = requireString(input.preferredIndustry, 'preferred industry', MAX_FIELD_LENGTH);

    try {
        await inngest.send({
            // Per-user id: Inngest dedupes for 24h, so replaying this
            // action cannot re-trigger welcome mail / Kit tagging.
            id: `app/user.created/${user.id}`,
            name: 'app/user.created',
            data: {
                email: user.email,
                name: user.name,
                country,
                investmentGoals,
                riskTolerance,
                preferredIndustry,
            },
        });
    } catch (error) {
        // Welcome email failure must not fail sign-up.
        console.error('Failed to send onboarding event:', error);
    }

    return { success: true };
};
