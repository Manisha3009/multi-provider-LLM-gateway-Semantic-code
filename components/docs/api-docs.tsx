"use client";

import { useState } from "react";
import { CopyButton } from "@/components/shared/copy-button";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { useOrigin } from "@/hooks/use-browser-value";
import { ENDPOINTS, ERRORS, STAGES, type Endpoint } from "./content";

type Language = "powershell" | "curl" | "javascript";

function example({ method, path, body, access }: Endpoint, origin: string, language: Language): string {
  const url = origin + path;
  const auth = access !== "public";
  const json = body && JSON.stringify(body, null, 2);
  if (language === "powershell") {
    return [
      ...(auth ? ['$headers = @{ Authorization = "Bearer $env:ADMIN_TOKEN" }'] : []),
      ...(json ? [`$body = @'\n${json}\n'@`] : []),
      `Invoke-RestMethod -Method ${method} -Uri "${url}"${auth ? " -Headers $headers" : ""}${json ? ' -ContentType "application/json" -Body $body' : ""}`,
    ].join("\n");
  }
  if (language === "curl") {
    return [
      `curl -X ${method} "${url}"`,
      ...(auth ? ['  -H "Authorization: Bearer $ADMIN_TOKEN"'] : []),
      ...(json ? ['  -H "Content-Type: application/json"', `  -d '${json}'`] : []),
    ].join(" \\\n");
  }
  const headers = [
    ...(auth ? ["    Authorization: `Bearer ${process.env.ADMIN_TOKEN}`,"] : []),
    ...(json ? ['    "Content-Type": "application/json",'] : []),
  ];
  return [
    `const response = await fetch("${url}", {`,
    `  method: "${method}",`,
    ...(headers.length ? ["  headers: {", ...headers, "  },"] : []),
    ...(json ? [`  body: JSON.stringify(${json.replace(/\n/g, "\n  ")}),`] : []),
    "});",
    "const data = await response.json();",
  ].join("\n");
}

function Code({ text, label }: { text: string; label: string }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border bg-[#faf8f3]">
      <div className="flex items-center justify-between border-b py-0.5 pr-1 pl-3 text-[13px] text-muted-foreground"><span>{label}</span><CopyButton text={text} iconOnly label={`Copy ${label.toLowerCase()}`} /></div>
      <pre className="max-h-96 overflow-auto p-3 font-mono text-[12.5px] leading-relaxed" tabIndex={0}>{text}</pre>
    </div>
  );
}

const ACCESS = { public: ["neutral", "Public"], access: ["lavender", "Signed in"], admin: ["rose", "Admin only"] } as const;
const slug = (e: Endpoint) => `${e.method}-${e.path.split("?")[0]}`.toLowerCase().replace(/[^a-z]+/g, "-");

export function ApiDocs() {
  const origin = useOrigin();
  const [language, setLanguage] = useState<Language>("powershell");
  return (
    <>
      <PageHeader title="API Documentation" description="Call the gateway from your own code. Every endpoint speaks JSON.">
        <Segmented label="Example language" value={language} onChange={setLanguage} options={[{ value: "powershell", label: "PowerShell" }, { value: "curl", label: "curl" }, { value: "javascript", label: "JavaScript" }]} />
      </PageHeader>
      <div className="space-y-5">
        <Card className="grid gap-6 p-5 sm:p-6 md:grid-cols-2">
          <div className="text-sm">
            <h2 className="text-base font-semibold">Signing in</h2>
            <p className="mt-1.5">
              Send <code className="font-mono text-[13px]">Authorization: Bearer YOUR_ADMIN_TOKEN</code>. The token is the ADMIN_TOKEN environment
              variable. A development server without one accepts every call.
            </p>
            <p className="mt-2 text-muted-foreground">Keep the token on a server. Anyone who has it can spend your provider credits.</p>
          </div>
          <nav aria-label="Endpoints">
            <h2 className="text-base font-semibold">Endpoints</h2>
            <ul className="mt-1.5 grid gap-1 text-sm">
              {ENDPOINTS.map((e) => (
                <li key={slug(e)}><a href={`#${slug(e)}`} className="group flex gap-3 rounded"><span className="w-14 shrink-0 font-mono text-[13px] text-muted-foreground">{e.method}</span><span className="font-mono text-[13px] break-all group-hover:underline">{e.path.split("?")[0]}</span></a></li>
              ))}
            </ul>
          </nav>
        </Card>
        {ENDPOINTS.map((e) => {
          const [tone, label] = ACCESS[e.access];
          return (
            <Card key={slug(e)} id={slug(e)} className="scroll-mt-20 p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-mono text-[15px] font-semibold break-all">{e.method} {e.path.split("?")[0]}</h2>
                <Badge variant={tone}>{label}</Badge>
              </div>
              <p className="mt-2 max-w-prose text-sm text-muted-foreground">{e.summary}</p>
              {e.fields && (
                <dl className="mt-4 divide-y border-y text-sm">
                  {e.fields.map(([name, type, text]) => (
                    <div key={name} className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[10rem_11rem_minmax(0,1fr)]">
                      <dt className="font-mono text-[13px] font-medium">{name}</dt>
                      <dd className="text-[13px] text-muted-foreground">{type}</dd>
                      <dd>{text}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-5 grid gap-4 xl:grid-cols-2">
                <Code label="Request" text={example(e, origin, language)} />
                <Code label="Response" text={JSON.stringify(e.response, null, 2)} />
              </div>
            </Card>
          );
        })}
        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold">Errors</h2>
          <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">Every failure has the same shape. Retry only when retryable is true, and wait for the Retry-After header if there is one.</p>
          <div className="mt-4 grid gap-6 xl:grid-cols-2">
            <Code label="Error body" text={JSON.stringify({ error: { code: "provider_rate_limited", message: "Groq is rate limiting this account. Try again shortly.", retryable: true, provider: "groq" } }, null, 2)} />
            <dl className="divide-y border-y text-sm">
              {ERRORS.map(([status, codes, text]) => (
                <div key={codes} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 py-2"><dt className="font-mono text-[13px] font-medium">{status}</dt><dd><code className="font-mono text-[13px] break-words">{codes}</code><span className="block text-muted-foreground">{text}</span></dd></div>
              ))}
            </dl>
          </div>
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold">What happens to a prompt</h2>
          <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">
            The example follows “Explain semantic caching to me”, sent while “What is semantic caching?” is already stored. The scores are made up for illustration.
          </p>
          <ol className="mt-5 grid gap-x-10 gap-y-5 md:grid-cols-2">
            {STAGES.map(([title, text, sample], i) => (
              <li key={title} className="flex gap-3 text-sm">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-lavender text-[13px] font-semibold text-plum-ink">{i + 1}</span>
                <div className="min-w-0"><h3 className="font-semibold">{title}</h3><p className="mt-0.5 text-muted-foreground">{text}</p><p className="mt-1.5 rounded-md bg-muted px-2 py-1 font-mono text-[12.5px] break-words">{sample}</p></div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
