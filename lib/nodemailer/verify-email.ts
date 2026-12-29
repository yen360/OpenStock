import { transporter } from "@/lib/nodemailer";

const escapeHtml = (value: string) =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

export const sendVerificationEmail = async (
    { email, name, verifyUrl }: { email: string; name?: string | null; verifyUrl: string }
) => {
    if (!transporter || !process.env.NODEMAILER_EMAIL || !process.env.NODEMAILER_PASSWORD) {
        throw new Error('Email credentials not configured');
    }

    const firstName = name?.trim().split(' ')[0] || 'there';
    // No encodeURI: better-auth already percent-encodes callbackURL;
    // re-encoding breaks the link (INVALID_CALLBACK_URL, PR #9).
    const escapedVerifyUrl = escapeHtml(verifyUrl);
    const html = `
        <div style="background:#000;padding:32px;font-family:Arial,sans-serif;color:#fff;">
            <div style="max-width:560px;margin:0 auto;border:1px solid #333;border-radius:12px;padding:32px;background:#111;">
                <h1 style="margin:0 0 16px;font-size:28px;">Verify your email</h1>
                <p style="margin:0 0 16px;color:#d4d4d8;">Hi ${escapeHtml(firstName)},</p>
                <p style="margin:0 0 24px;color:#d4d4d8;line-height:1.6;">
                    Confirm this email address to finish creating your Openstock account.
                    The link expires in 1 hour.
                </p>
                <a href="${escapedVerifyUrl}" style="display:inline-block;background:#facc15;color:#111827;padding:12px 20px;border-radius:9999px;text-decoration:none;font-weight:700;">Verify email</a>
                <p style="margin:24px 0 0;color:#a1a1aa;line-height:1.6;">
                    If you did not sign up, you can safely ignore this email.
                </p>
            </div>
        </div>
    `;

    const info = await transporter.sendMail({
        from: `"Openstock" <${process.env.NODEMAILER_EMAIL}>`,
        to: email,
        subject: 'Verify your Openstock email',
        text: `Verify your email: ${verifyUrl}`,
        html,
    });

    console.log('Verification email sent successfully:', info.messageId);
    return info;
};
