import Link from "next/link";
import { Card } from "@/components/ui/card";

export default function AuthErrorPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl items-center justify-center px-4">
      <Card className="w-full max-w-lg space-y-3">
        <h1 className="text-2xl font-semibold text-slate-900">Sign-in failed</h1>
        <p className="text-sm text-slate-600">
          We could not complete the authentication flow. Please return to the landing page and try
          signing in again.
        </p>
        <Link href="/" className="text-sm font-medium text-blue-700 hover:text-blue-800">
          Back to landing page
        </Link>
      </Card>
    </main>
  );
}
