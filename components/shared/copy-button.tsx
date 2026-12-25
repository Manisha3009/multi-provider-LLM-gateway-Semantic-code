"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label = "Copy", iconOnly }: { text: string; label?: string; iconOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("The browser blocked copying. Select the text and copy it by hand.");
    }
  }
  const Icon = copied ? Check : Copy;
  return (
    <Button variant="ghost" size={iconOnly ? "icon-sm" : "sm"} onClick={copy} aria-label={iconOnly ? label : undefined}>
      <Icon />
      {!iconOnly && (copied ? "Copied" : label)}
    </Button>
  );
}
