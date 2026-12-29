import { transporter } from "@/lib/nodemailer";

const escapeHtml = (value: string) =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

// Sent when someone signs up with an email that already has an account.
// Tells the owner how to claim/recover safely; never confirms a password.
export const sendExistingAccountEmail = async (
    { email, name, verified }: { email: string; name?: string | null; verified: boolean }
) => {
    if (!transporter || !process.env.NODEMAILER_EMAIL || !process.env.NODEMAILER_PASSWORD) {
        throw new Error('Email credentials not configured');
    }

    const firstName = verified ? (name?.trim().split(/\s+/)[0]?.slice(0, 50) || 'there') : 'there';
    const base = 'https://my-openstock.vercel.app';
    const guidance = verified
        ? 'An account with this email already exists. If that was you, just sign in. If it was not you, no action is needed — your password was not changed.'
        : 'An unverified account with this email already exists. If that was you, sign in and we will send a fresh verification link. If you did not create it, reset the password to claim the account, or ignore this email and the account stays unverified. Do not click any earlier verification link for this account — it would activate a password you did not set.';
    const actionUrl = verified ? `${base}/sign-in` : `${base}/forgot-password`;
    const actionLabel = verified ? 'Sign in' : 'Reset password';

    const html = `
        <div style="background:#000;padding:32px;font-family:Arial,sans-serif;color:#fff;">
            <div style="max-width:560px;margin:0 auto;border:1px solid #333;border-radius:12px;padding:32px;background:#111;">
                <h1 style="margin:0 0 16px;font-size:28px;">Sign-up attempt</h1>
                <p style="margin:0 0 16px;color:#d4d4d8;">Hi ${escapeHtml(firstName)},</p>
                <p style="margin:0 0 24px;color:#d4d4d8;line-height:1.6;">${escapeHtml(guidance)}</p>
                <a href="${actionUrl}" style="display:inline-block;background:#facc15;color:#111827;padding:12px 20px;border-radius:9999px;text-decoration:none;font-weight:700;">${actionLabel}</a>
            </div>
        </div>
    `;

    const info = await transporter.sendMail({
        from: `"Openstock" <${process.env.NODEMAILER_EMAIL}>`,
        to: email,
        subject: 'Someone tried to sign up with your email',
        text: `${guidance} ${actionUrl}`,
        html,
    });

    console.log('Existing-account email sent successfully:', info.messageId);
    return info;
};
