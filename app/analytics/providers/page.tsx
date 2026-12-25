import type { Metadata } from "next";
import { ProviderAnalytics } from "@/components/analytics/provider-analytics";

export const metadata: Metadata = { title: "Provider Analytics" };

export default function Page() {
  return <ProviderAnalytics />;
}
