import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { getDashboardOverviewData } from "@/lib/content/loader";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, supabaseConfigured } = await getAuthenticatedUser();

  const hasGuestCookie = Boolean((await cookies()).get("ghostly_guest")?.value);
  if (supabaseConfigured && !user && !hasGuestCookie) {
    redirect("/signin?next=/dashboard");
  }

  const overview = await getDashboardOverviewData({
    userId: user?.id ?? null,
    userEmail: user?.email ?? null,
  });

  return (
    <DashboardShell
      userEmail={overview.userSummary.email}
      aiCreditBalance={overview.userSummary.aiCreditBalance}
      hasUniqueUnlock={overview.userSummary.hasUniqueUnlock}
      localPreviewMode={!supabaseConfigured}
    >
      {children}
    </DashboardShell>
  );
}
