import type { Metadata } from "next";
import { Playground } from "@/components/playground/playground";

export const metadata: Metadata = { title: "AI Playground" };

export default function Page() {
  return <Playground />;
}
