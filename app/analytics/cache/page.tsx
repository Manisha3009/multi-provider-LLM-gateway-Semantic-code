import type { Metadata } from "next";
import { CacheAnalytics } from "@/components/analytics/cache-analytics";

export const metadata: Metadata = { title: "Cache Analytics" };

export default function Page() {
  return <CacheAnalytics />;
}
