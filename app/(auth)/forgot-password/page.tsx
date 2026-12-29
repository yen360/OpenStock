'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import InputField from '@/components/forms/InputField';
import FooterLink from '@/components/forms/FooterLink';
import OpenDevSocietyBranding from '@/components/OpenDevSocietyBranding';
import { authClient } from '@/lib/better-auth/client';
import TurnstileWidget from '@/components/forms/TurnstileWidget';

type ForgotPasswordFormData = {
    email: string;
};

const ForgotPasswordPage = () => {
    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<ForgotPasswordFormData>({
        defaultValues: {
            email: '',
        },
        mode: 'onBlur',
    });

    const [captchaToken, setCaptchaToken] = useState('');
    const [captchaKey, setCaptchaKey] = useState(0);
    const captchaRequired = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
    const onSubmit = async (data: ForgotPasswordFormData) => {
        try {
            const { error } = await authClient.requestPasswordReset({
                email: data.email,
                redirectTo: '/reset-password',
                fetchOptions: { headers: { 'x-captcha-response': captchaToken } },
            });
            setCaptchaToken('');
            setCaptchaKey((k) => k + 1);

            if (!error) {
                toast.success('If an account exists for that email, a reset link has been sent.');
                return;
            }

            toast.error('Password reset unavailable', {
                description: 'Unable to start password reset.',
            });
        } catch (error) {
            toast.error('Password reset unavailable', {
                description: error instanceof Error ? error.message : 'Unable to start password reset.',
            });
        }
    };

    return (
        <>
            <h1 className="form-title">Forgot your password?</h1>
            <p className="text-sm text-gray-400 mb-6">
                Enter your email address and we&apos;ll send you a password reset link.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                <InputField
                    name="email"
                    label="Email"
                    placeholder="opendevsociety@cc.cc"
                    register={register}
                    error={errors.email}
                    validation={{
                        required: 'Email is required',
                        pattern: {
                            value: /^[\w-.]+@([\w-]+\.)+[\w-]{2,}$/,
                            message: 'Please enter a valid email address',
                        },
                    }}
                />

                <TurnstileWidget key={captchaKey} onToken={setCaptchaToken} />
                <Button type="submit" disabled={isSubmitting || (captchaRequired && !captchaToken)} className="yellow-btn w-full mt-5">
                    {isSubmitting ? 'Sending reset link' : 'Send reset link'}
                </Button>

                <FooterLink text="Remembered it?" linkText="Sign in" href="/sign-in" />
                <OpenDevSocietyBranding outerClassName="mt-10 flex justify-center" />
            </form>
        </>
    );
};

export default ForgotPasswordPage;
