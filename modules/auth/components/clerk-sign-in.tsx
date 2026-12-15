"use client";

import { SignIn } from "@clerk/nextjs";

export function ClerkSignIn() {
  return <div className="flex min-h-svh items-center justify-center bg-background-full p-4"><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" /></div>;
}
