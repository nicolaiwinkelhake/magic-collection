import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AverageDeckClient } from "@/components/AverageDeckClient";

export const dynamic = "force-dynamic";

export default async function AverageDeckPage({
  params,
  searchParams,
}: {
  params: { name: string };
  searchParams: { partner?: string; sub?: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const name = decodeURIComponent(params.name);
  return <AverageDeckClient name={name} partner={searchParams.partner ?? null} initialSub={searchParams.sub ?? ""} />;
}
