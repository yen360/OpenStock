import FooterLink from '@/components/forms/FooterLink';
import OpenDevSocietyBranding from '@/components/OpenDevSocietyBranding';

const CheckEmailPage = () => (
    <>
        <h1 className="form-title">Check your email</h1>
        <p className="text-sm text-gray-400 mb-6">
            We sent you a verification link. Click it to finish creating your
            account — it expires in 1 hour. Check spam if you don&apos;t see it. Already signed up before? Signing in sends a fresh link.
        </p>
        <FooterLink text="Already verified?" linkText="Sign in" href="/sign-in" />
        <OpenDevSocietyBranding outerClassName="mt-10 flex justify-center" />
    </>
);

export default CheckEmailPage;
