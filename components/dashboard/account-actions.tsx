"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export function AccountActions() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setError(null);

    const response = await fetch("/api/profile", { method: "DELETE" });
    if (!response.ok) {
      setError("Could not delete account. Please try again.");
      setDeleting(false);
      return;
    }

    router.push("/");
    router.refresh();
  };

  if (confirming) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-midnight">Delete your account and all profile data?</p>
        <div className="flex gap-2">
          <Button variant="danger" onClick={deleteAccount} disabled={deleting}>
            {deleting ? "Deleting..." : "Yes, delete"}
          </Button>
          <Button variant="outline" onClick={() => { setConfirming(false); setError(null); }} disabled={deleting}>
            Cancel
          </Button>
        </div>
        {error && <p className="text-sm text-mango-deep">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={signOut}>
        Sign out
      </Button>
      <Button variant="danger" onClick={() => setConfirming(true)}>
        Delete account
      </Button>
    </div>
  );
}
