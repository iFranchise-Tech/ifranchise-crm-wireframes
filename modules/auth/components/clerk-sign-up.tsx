"use client";

import { SignUp } from "@clerk/nextjs";

export function ClerkSignUp() {
  return <div className="flex min-h-svh items-center justify-center bg-background-full p-4"><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></div>;
}
