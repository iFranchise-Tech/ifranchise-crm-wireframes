import { SignInFlow } from "@/modules/auth/components/sign-in-flow";
import { ClerkSignIn } from "@/modules/auth/components/clerk-sign-in";

export default function SignInPage() {
  return process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? <ClerkSignIn /> : <SignInFlow />;
}
