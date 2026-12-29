'use server';

import { auth } from "@/lib/better-auth/auth";
import { inngest } from "@/lib/inngest/client";
import { requireParams, requireString } from "@/lib/validation";
import { headers } from "next/headers";

// These actions run before a session exists, so they cannot require one. They
// check argument types up front and leave credential rules to better-auth.
const MAX_EMAIL_LENGTH = 320;
const MAX_PASSWORD_LENGTH = 1024;
const MAX_FIELD_LENGTH = 200;

export const signUpWithEmail = async (data: SignUpFormData) => {
    try {
        const input = requireParams(data);
        const email = requireString(input.email, 'email', MAX_EMAIL_LENGTH);
        const password = requireString(input.password, 'password', MAX_PASSWORD_LENGTH);
        const fullName = requireString(input.fullName, 'full name', MAX_FIELD_LENGTH);
        const country = requireString(input.country, 'country', MAX_FIELD_LENGTH);
        const investmentGoals = requireString(input.investmentGoals, 'investment goals', MAX_FIELD_LENGTH);
        const riskTolerance = requireString(input.riskTolerance, 'risk tolerance', MAX_FIELD_LENGTH);
        const preferredIndustry = requireString(input.preferredIndustry, 'preferred industry', MAX_FIELD_LENGTH);

        const response = await auth.api.signUpEmail({ body: { email, password, name: fullName } })

        if (response) {
            try {
                console.log('📤 Sending Inngest event: app/user.created');
                await inngest.send({
                    name: 'app/user.created',
                    data: { email, name: fullName, country, investmentGoals, riskTolerance, preferredIndustry }
                });
                console.log('✅ Inngest event sent successfully');
            } catch (error) {
                console.error('❌ Failed to send Inngest event:', error);
                // Don't fail signup if email fails
            }
        }

        return { success: true }
    } catch (e) {
        console.log('Sign up failed', e)
        const code = (e as { body?: { code?: string } })?.body?.code;
        if (code === 'EMAIL_PASSWORD_SIGN_UP_DISABLED') {
            return { success: false, error: 'Sign-ups are paused for now. Please check back soon.' }
        }
        return { success: false, error: 'Sign up failed' }
    }
}

export const signInWithEmail = async (data: SignInFormData) => {
    try {
        const input = requireParams(data);
        const email = requireString(input.email, 'email', MAX_EMAIL_LENGTH);
        const password = requireString(input.password, 'password', MAX_PASSWORD_LENGTH);

        const response = await auth.api.signInEmail({ body: { email, password } })

        // Update lastActiveAt
        if (response) {
            try {
                // Dynamic import or ensure path is correct
                const { connectToDatabase } = await import("@/database/mongoose");
                const mongoose = await connectToDatabase();
                const db = mongoose.connection.db;
                if (db) {
                    await db.collection('user').updateOne(
                        { email: response.user.email }, // the account just authenticated, not client input
                        { $set: { lastActiveAt: new Date() } }
                    );
                }
            } catch (err) {
                console.error("Failed to update lastActiveAt", err);
            }
        }

        return { success: true }
    } catch (e) {
        console.log('Sign in failed', e)
        return { success: false, error: 'Sign in failed' }
    }
}

export const requestPasswordResetEmail = async (data: { email: string }) => {
    if (!process.env.NODEMAILER_EMAIL || !process.env.NODEMAILER_PASSWORD) {
        return { success: false, error: 'Password reset email is not configured.' }
    }

    try {
        const email = requireString(requireParams(data).email, 'email', MAX_EMAIL_LENGTH);
        const configuredBaseUrl = process.env.BETTER_AUTH_URL;
        const baseUrl = configuredBaseUrl || (
            process.env.NODE_ENV !== 'production' ? 'http://localhost:3000' : null
        );

        if (!baseUrl) {
            return {
                success: false,
                error: 'BETTER_AUTH_URL must be configured before password reset emails can be sent.',
            }
        }

        await auth.api.requestPasswordReset({
            body: {
                email,
                redirectTo: `${baseUrl}/reset-password`,
            },
        });

        return { success: true }
    } catch (e) {
        console.log('Password reset request failed', e)
        return { success: false, error: 'Unable to send password reset email.' }
    }
}

export const resetPasswordWithToken = async (
    data: { token: string; newPassword: string }
) => {
    try {
        const input = requireParams(data);
        const token = requireString(input.token, 'token', 512);
        const newPassword = requireString(input.newPassword, 'password', MAX_PASSWORD_LENGTH);

        await auth.api.resetPassword({
            body: {
                token,
                newPassword,
            },
        });

        return { success: true }
    } catch (e) {
        console.log('Password reset failed', e)
        return { success: false, error: 'Reset link is invalid or expired.' }
    }
}

export const signOut = async () => {
    try {
        await auth.api.signOut({ headers: await headers() });
    } catch (e) {
        console.log('Sign out failed', e)
        return { success: false, error: 'Sign out failed' }
    }
}

