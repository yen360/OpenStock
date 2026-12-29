const KIT_API_URL = 'https://api.kit.com/v4';

interface KitConfig {
    apiKey: string;
    apiSecret: string;
}

const getConfig = (): KitConfig => {
    const apiKey = process.env.KIT_API_KEY;
    const apiSecret = process.env.KIT_API_SECRET;

    if (!apiKey || !apiSecret) {
        throw new Error("KIT_API_KEY or KIT_API_SECRET is not defined in environment variables.");
    }

    return { apiKey, apiSecret };
};

export const kit = {
    /**
     * Add a subscriber to a form (e.g., Welcome List)
     */
    addSubscriber: async (email: string, firstName: string, fields?: Record<string, string>, formId?: string) => {
        const { apiKey } = getConfig();
        // Default form ID if not provided - user should set this in env or pass it
        const targetFormId = formId || process.env.KIT_WELCOME_FORM_ID;

        if (!targetFormId) {
            console.warn("Skipping Kit subscription: No Form ID provided.");
            return;
        }

        try {
            const response = await fetch(`https://api.convertkit.com/v3/forms/${targetFormId}/subscribe`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    api_key: apiKey,
                    email,
                    first_name: firstName,
                    fields // Pass custom fields (e.g., ai_intro)
                }),
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(JSON.stringify(error));
            }
            return await response.json();
        } catch (error) {
            console.error("Kit API Error (addSubscriber):", error);
            throw error;
        }
    },

    /**
     * Subscribe someone to Kit by applying a tag (creates the subscriber if new).
     * Used for OpenStock sign-ups so the weekly newsletter reaches them.
     */
    tagSubscriber: async (email: string, firstName: string, tagId?: string) => {
        const { apiKey } = getConfig();
        const targetTagId = tagId || process.env.KIT_SIGNUP_TAG_ID || '24061795'; // Kit tag "OpenStock users"
        const response = await fetch(`https://api.convertkit.com/v3/tags/${targetTagId}/subscribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ api_key: apiKey, email, first_name: firstName }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(`Kit tag subscribe failed (${response.status}): ${JSON.stringify(body)}`);
        }
        return {
            subscriberId: body.subscription?.subscriber?.id ?? null,
            state: body.subscription?.state ?? null,
        };
    },

    /**
     * Create a broadcast for an explicit tag audience (Kit API v4).
     *
     * Fail closed by design: there is no way to call this without tag IDs,
     * so a broadcast can never default to every subscriber in the account
     * (the v3 endpoint had no audience filter at all). Draft-only unless
     * the caller explicitly opts into sending.
     *
     * Requires KIT_V4_API_KEY (Kit Settings > Developer, v4 key with
     * emails:write, plus emails:send when actually sending). The v3
     * KIT_API_KEY/KIT_API_SECRET pair does not work here.
     */
    sendBroadcast: async (
        subject: string,
        content: string,
        options: { tagIds: number[]; draftOnly?: boolean },
    ) => {
        const tagIds = options?.tagIds;
        if (!Array.isArray(tagIds) || tagIds.length === 0 ||
            tagIds.some((id) => !Number.isInteger(id) || id <= 0)) {
            throw new Error("sendBroadcast requires explicit positive integer tagIds; refusing to broadcast to all subscribers.");
        }
        if (!subject?.trim() || !content?.trim()) {
            throw new Error("sendBroadcast requires a subject and content.");
        }
        const v4ApiKey = process.env.KIT_V4_API_KEY;
        if (!v4ApiKey) {
            throw new Error("KIT_V4_API_KEY is not defined; refusing to fall back to the unfiltered v3 broadcast endpoint.");
        }
        const draftOnly = options.draftOnly !== false;
        const now = new Date();
        const response = await fetch(`${KIT_API_URL}/broadcasts`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Kit-Api-Key': v4ApiKey,
            },
            body: JSON.stringify({
                subject,
                content,
                description: subject,
                preview_text: subject,
                public: false,
                published_at: now.toISOString(),
                // Draft when send_at is null; schedule 1 minute out when sending.
                send_at: draftOnly ? null : new Date(now.getTime() + 60000).toISOString(),
                subscriber_filter: [
                    { all: tagIds.map((id) => ({ type: 'tag', ids: [id] })) },
                ],
            }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(`Kit v4 broadcast failed (${response.status}): ${JSON.stringify(body)}`);
        }
        return body;
    },

    /**
     * List subscribers from Kit (for verification/logging)
     */
    listSubscribers: async () => {
        const { apiSecret } = getConfig();
        try {
            const response = await fetch(`https://api.convertkit.com/v3/subscribers?api_secret=${apiSecret}`, {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' },
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(JSON.stringify(error));
            }
            return await response.json(); // Returns { total_subscribers, page, total_pages, subscribers: [...] }
        } catch (error) {
            console.error("Kit API Error (listSubscribers):", error);
            throw error;
        }
    }
};
