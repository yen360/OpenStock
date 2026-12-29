import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/nodemailer', () => ({
    transporter: {
        sendMail: vi.fn(),
    },
}));

import { transporter } from '@/lib/nodemailer';
import { sendPasswordResetEmail } from '@/lib/nodemailer/reset-password';

describe('sendPasswordResetEmail', () => {
    const originalEnv = { ...process.env };
    const sendMailMock = vi.mocked(transporter!.sendMail);

    beforeEach(() => {
        process.env = {
            ...originalEnv,
            NODEMAILER_EMAIL: 'sender@example.com',
            NODEMAILER_PASSWORD: 'secret',
        };
        sendMailMock.mockReset();
        sendMailMock.mockResolvedValue({ messageId: 'msg-123' } as never);
    });

    afterEach(() => {
        process.env = { ...originalEnv };
    });

    it('escapes interpolated values before building the HTML email', async () => {
        await sendPasswordResetEmail({
            email: 'user@example.com',
            name: '<Admin&Co.>',
            resetUrl: 'https://example.com/api/auth/reset-password/abc?callbackURL=%2Freset-password&next=<script>',
        });

        expect(sendMailMock).toHaveBeenCalledTimes(1);
        const [mailOptions] = sendMailMock.mock.calls[0];

        expect(mailOptions.html).toContain('Hi &lt;Admin&amp;Co.&gt;,');
        // callbackURL must stay single-encoded (%2F, not %252F) or
        // better-auth rejects the link with INVALID_CALLBACK_URL.
        expect(mailOptions.html).toContain('href="https://example.com/api/auth/reset-password/abc?callbackURL=%2Freset-password&amp;next=&lt;script&gt;"');
        expect(mailOptions.html).not.toContain('%252F');
        expect(mailOptions.html).not.toContain('<script>');
        expect(mailOptions.text).toContain('https://example.com/api/auth/reset-password/abc?callbackURL=%2Freset-password&next=<script>');
    });

    it('throws when reset email credentials are missing', async () => {
        delete process.env.NODEMAILER_EMAIL;
        delete process.env.NODEMAILER_PASSWORD;

        await expect(
            sendPasswordResetEmail({
                email: 'user@example.com',
                name: 'User',
                resetUrl: 'https://example.com/reset-password?token=test',
            })
        ).rejects.toThrow('Email credentials not configured');
    });
});
