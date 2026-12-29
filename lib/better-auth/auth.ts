import { betterAuth } from "better-auth";
import {mongodbAdapter} from "better-auth/adapters/mongodb";
import {connectToDatabase} from "@/database/mongoose";
import {nextCookies} from "better-auth/next-js";
import {captcha} from "better-auth/plugins";
import { sendPasswordResetEmail } from "@/lib/nodemailer/reset-password";
import { sendVerificationEmail } from "@/lib/nodemailer/verify-email";
import { sendExistingAccountEmail } from "@/lib/nodemailer/existing-account";
import { inngest } from "@/lib/inngest/client";
import { after } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";


const createAuth = async () => {
    const mongoose = await connectToDatabase();
    const db = mongoose.connection;
    const database = db.db;

    if (!db || !database) {
        throw new Error("MongoDB connection not found!");
    }

    // Per-address mail throttle: IP limits don't stop mail-bombing one
    // inbox from many IPs (and burning the Gmail quota resets rely on).
    // Max 3 auth emails per address per hour across all kinds.
    const mailAllowed = async (kind: string, email: string): Promise<boolean> => {
        try {
            const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
            const result = await database.collection('mailThrottle').findOneAndUpdate(
                { _id: `${kind}:${email.toLowerCase()}` as never },
                [
                    {
                        $set: {
                            count: {
                                $cond: [
                                    { $gt: ['$windowStart', hourAgo] },
                                    { $add: [{ $ifNull: ['$count', 0] }, 1] },
                                    1,
                                ],
                            },
                            windowStart: {
                                $cond: [{ $gt: ['$windowStart', hourAgo] }, '$windowStart', new Date()],
                            },
                        },
                    },
                ],
                { upsert: true, returnDocument: 'after' },
            );
            return (result?.count ?? 1) <= 3;
        } catch (error) {
            console.error('Mail throttle check failed, allowing:', error);
            return true;
        }
    };

    return betterAuth({
        database: mongodbAdapter(database),
       secret: process.env.BETTER_AUTH_SECRET,
        // Preview deployments get their own origin; a fixed production
        // baseURL makes better-auth 403 every preview sign-in
        // (INVALID_ORIGIN) and points reset links at production.
        baseURL: process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_BRANCH_URL
            ? `https://${process.env.VERCEL_BRANCH_URL}`
            : process.env.BETTER_AUTH_URL,
        trustedOrigins: [
            process.env.BETTER_AUTH_URL,
            process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
            process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
        ].filter((origin): origin is string => Boolean(origin)),
        emailAndPassword: {
            enabled: true,
            disableSignUp: false, // soft launch: verification required below
            requireEmailVerification: true,
            minPasswordLength: 8,
            maxPasswordLength: 128,
            autoSignIn: true,
            sendResetPassword: async ({ user, url }) => {
                // after() keeps the serverless function alive until the mail
                // is sent, without making the response wait on SMTP.
                after(async () => {
                    try {
                        if (!(await mailAllowed('reset', user.email))) return;
                        await sendPasswordResetEmail({
                            email: user.email,
                            name: user.name,
                            resetUrl: url,
                        });
                    } catch (error) {
                        console.error('Failed to send password reset email:', error);
                    }
                });
            },
            onExistingUserSignUp: async ({ user }) => {
                after(async () => {
                    try {
                        if (!(await mailAllowed('notice', user.email))) return;
                        await sendExistingAccountEmail({
                            email: user.email,
                            name: user.name,
                            verified: user.emailVerified,
                        });
                    } catch (error) {
                        console.error('Failed to send existing-account email:', error);
                    }
                });
            },
            // Enumeration protection: fake sign-up response must look like
            // a real one (24-char ObjectId, image null, profile fields).
            customSyntheticUser: ({ coreFields, additionalFields }) => ({
                ...coreFields,
                ...additionalFields,
                id: new ObjectId().toHexString(),
            }),
        },
        user: {
            additionalFields: {
                country: { type: "string", required: false, input: true, validator: { input: z.string().regex(/^[A-Z]{2}$/) } },
                investmentGoals: { type: "string", required: false, input: true, validator: { input: z.enum(['Growth', 'Income', 'Balanced', 'Conservative']) } },
                riskTolerance: { type: "string", required: false, input: true, validator: { input: z.enum(['Low', 'Medium', 'High']) } },
                preferredIndustry: { type: "string", required: false, input: true, validator: { input: z.enum(['Technology', 'Healthcare', 'Finance', 'Energy', 'Consumer Goods']) } },
            },
        },
        emailVerification: {
            sendOnSignUp: true,
            sendOnSignIn: true,
            autoSignInAfterVerification: true,
            sendVerificationEmail: async ({ user, url }) => {
                after(async () => {
                    try {
                        if (!(await mailAllowed('verify', user.email))) return;
                        await sendVerificationEmail({
                            email: user.email,
                            name: user.name,
                            verifyUrl: url,
                        });
                    } catch (error) {
                        console.error('Failed to send verification email:', error);
                    }
                });
            },
            // Welcome email + Kit tagging only after the address is proven.
            afterEmailVerification: async (user) => {
                const profile = user as typeof user & {
                    country?: string;
                    investmentGoals?: string;
                    riskTolerance?: string;
                    preferredIndustry?: string;
                };
                if (!profile.country && !profile.investmentGoals) {
                    return; // pre-existing account verifying late: no welcome
                }
                try {
                    await inngest.send({
                        id: `app/user.created/${user.id}`,
                        name: 'app/user.created',
                        data: {
                            email: user.email,
                            name: user.name,
                            country: profile.country ?? 'SG',
                            investmentGoals: profile.investmentGoals ?? 'Growth',
                            riskTolerance: profile.riskTolerance ?? 'Medium',
                            preferredIndustry: profile.preferredIndustry ?? 'Technology',
                        },
                    });
                } catch (error) {
                    console.error('Failed to send onboarding event:', error);
                }
            },
        },
        rateLimit: {
            enabled: true,
            storage: "database",
            window: 60,
            max: 100,
            customRules: {
                "/sign-in/email": { window: 60, max: 10 },
                "/sign-up/email": { window: 60, max: 5 },
                "/request-password-reset": { window: 60, max: 5 },
                "/reset-password": { window: 60, max: 10 },
                "/send-verification-email": { window: 60, max: 5 },
            },
        },
        databaseHooks: {
            user: {
                create: {
                    before: async (user) => ({
                        data: {
                            ...user,
                            image: user.image ?? null,
                            name: typeof user.name === 'string' ? user.name.slice(0, 100) : user.name,
                        },
                    }),
                },
            },
            session: {
                create: {
                    after: async (session) => {
                        try {
                            await database.collection('user').updateOne(
                                { _id: new ObjectId(session.userId) },
                                { $set: { lastActiveAt: new Date() } },
                            );
                        } catch (error) {
                            console.error('Failed to update lastActiveAt:', error);
                        }
                    },
                },
            },
        },
        plugins: [
            nextCookies(),
            // Active only once TURNSTILE_SECRET_KEY is set in Vercel.
            ...(process.env.TURNSTILE_SECRET_KEY
                ? [captcha({
                    provider: 'cloudflare-turnstile' as const,
                    secretKey: process.env.TURNSTILE_SECRET_KEY,
                    endpoints: ['/sign-up/email', '/request-password-reset'],
                })]
                : []),
        ],

    });
}

let authInstance: Awaited<ReturnType<typeof createAuth>> | null = null;

export const getAuth = async () => {
    if (!authInstance) {
        authInstance = await createAuth();
    }

    return authInstance;
}

export const auth = await getAuth();
