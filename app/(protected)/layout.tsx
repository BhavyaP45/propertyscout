import { redirect } from "next/navigation";
import { ExtensionTokenSync } from "@/components/auth/extension-token-sync";
import { getUser } from "@/lib/supabase/server";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    data: { user },
  } = await getUser();

  if (!user) redirect("/");

  return (
    <>
      <ExtensionTokenSync />
      {children}
    </>
  );
}
