import HomepageHeader from "@/components/ui/homepage-header";
import StorefrontFooter from "@/components/ui/storefront-footer";
import { getCurrentUserFromCookies } from "@/lib/auth/server";
import { hasCatalogBackend, listCatalogCategories } from "@/lib/storefront/catalog.server";

export default async function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, categories] = await Promise.all([
    getCurrentUserFromCookies(),
    hasCatalogBackend() ? listCatalogCategories() : undefined,
  ]);

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <HomepageHeader currentUser={session.user} categories={categories} />
      <main>{children}</main>
      <StorefrontFooter />
    </div>
  );
}
