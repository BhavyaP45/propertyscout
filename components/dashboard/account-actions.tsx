"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export function AccountActions() {
  const router = useRouter();

  const signOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const deleteAccount = async () => {
    const confirmed = window.confirm("Delete your account and all profile data?");
    if (!confirmed) return;

    const response = await fetch("/api/profile", { method: "DELETE" });
    if (!response.ok) {
      alert("Could not delete account.");
      return;
    }

    router.push("/");
    router.refresh();
  };

  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={signOut}>
        Sign out
      </Button>
      <Button variant="danger" onClick={deleteAccount}>
        Delete account
      </Button>
    </div>
  );
}
