import { notFound } from "next/navigation";
import { findNavItem, NAV_ITEMS } from "../../../components/shell/nav";
import { ViewPlaceholder } from "../../../components/ui/ViewPlaceholder";

// One shared preview route for the ten navigation targets. It renders the placeholder only;
// the individual pages are built in later stages.
export const dynamicParams = false;

export function generateStaticParams() {
  return NAV_ITEMS.map((item) => ({ view: item.id }));
}

export default async function WorkbenchViewPage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  const item = findNavItem(view);
  if (!item) notFound();
  return <ViewPlaceholder item={item} />;
}
