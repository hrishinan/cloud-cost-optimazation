import { notFound } from "next/navigation";
import { BUILT_VIEWS, findNavItem, NAV_ITEMS } from "../../../components/shell/nav";
import { ViewPlaceholder } from "../../../components/ui/ViewPlaceholder";

// Shared preview route for the navigation targets that are not built yet. Built views (see
// BUILT_VIEWS) have their own route folder and are not served from here.
export const dynamicParams = false;

export function generateStaticParams() {
  return NAV_ITEMS.filter((item) => !BUILT_VIEWS.has(item.id)).map((item) => ({ view: item.id }));
}

export default async function WorkbenchViewPage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  const item = findNavItem(view);
  if (!item || BUILT_VIEWS.has(item.id)) notFound();
  return <ViewPlaceholder item={item} />;
}
