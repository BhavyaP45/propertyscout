"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { sendTokenToExtension } from "@/lib/extension-bridge";

export function ExtensionTokenSync() {
  useEffect(() => {
    const supabase = createClient();

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) {
        sendTokenToExtension(session.access_token);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        sendTokenToExtension(session.access_token);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return null;
}
