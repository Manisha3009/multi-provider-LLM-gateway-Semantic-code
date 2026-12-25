import type { Metadata } from "next";
import { CacheView } from "@/components/cache/cache-view";

export const metadata: Metadata = { title: "Semantic Cache" };

export default function Page() {
  return <CacheView />;
}
