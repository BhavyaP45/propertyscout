import { redirect } from "next/navigation";
import { ExtensionTokenSync } from "@/components/auth/extension-token-sync";
import { createClient } from "@/lib/supabase/server";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  return (
    <>
      <ExtensionTokenSync />
      {children}
    </>
  );
}
