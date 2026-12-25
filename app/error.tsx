"use client";

import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";

export default function PageError({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState icon={TriangleAlert} title="This page ran into a problem" action={<Button onClick={reset}>Try again</Button>}>
      Nothing was lost. If it keeps happening, look at the terminal or the Vercel logs for the cause.
    </EmptyState>
  );
}
