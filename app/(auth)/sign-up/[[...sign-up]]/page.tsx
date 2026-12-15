import { ClerkSignUp } from "@/modules/auth/components/clerk-sign-up";

export default function SignUpPage() {
  return process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? <ClerkSignUp /> : <main className="grid min-h-svh place-items-center p-6 text-text-secondary">Configure Clerk to create an account.</main>;
}
