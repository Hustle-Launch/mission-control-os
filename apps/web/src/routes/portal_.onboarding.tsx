import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PortalGate } from "@/lib/auth-guards";
import { Button } from "@/components/mc/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/mc/card";
import { LogoLockup } from "@/components/mc/logo";
import { UserButton } from "@clerk/tanstack-react-start";
import { privatePageHead } from "@/lib/seo";

export const Route = createFileRoute("/portal_/onboarding")({
  head: () => privatePageHead("Client Onboarding"),
  component: () => (
    <PortalGate>
      <ClientOnboarding />
    </PortalGate>
  ),
});

const STEPS = [
  "Welcome",
  "Brand profile",
  "Approval calendar",
  "Email domain",
  "Ready",
] as const;

function ClientOnboarding() {
  const [step, setStep] = useState(0);
  const [brand, setBrand] = useState("");

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="mc-glass mx-4 mt-4 px-5 py-3 flex justify-between items-center rounded-[var(--radius-lg)]">
        <Link to="/" aria-label="Mission Control home">
          <LogoLockup sky />
        </Link>
        <UserButton />
      </header>
      <main className="flex-1 px-4 py-10 max-w-[32rem] mx-auto w-full space-y-6">
        <h1 className="text-2xl font-semibold">Client onboarding</h1>
        <p className="text-sm text-[var(--color-mocha-subtext0)]">
          Quick introduction to your Client Portal. Your account stays completely separate from
          your agency&apos;s internal team workspace.
        </p>

        <ol aria-label="Client onboarding steps" className="flex flex-wrap gap-2">
          {STEPS.map((s, i) => (
            <li
              key={s}
              aria-current={i === step ? "step" : undefined}
              className={`text-xs px-2.5 py-1 rounded-full border ${
                i === step
                  ? "mc-neon-border text-[var(--color-brand-sky)]"
                  : i < step
                    ? "border-[var(--color-mocha-green)] text-[var(--color-mocha-green)]"
                    : "border-[var(--color-mocha-surface1)] text-[var(--color-mocha-subtext0)]"
              }`}
            >
              {i + 1}. {s}
            </li>
          ))}
        </ol>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-[var(--color-mocha-text)]">
              Step {step + 1}: {STEPS[step]}
            </h2>
            <CardDescription>
              {step === 3
                ? "Your agency can optionally configure a custom sending domain for your brand."
                : "Review how shared reports, contacts, and social approvals work."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {step === 0 ? (
              <p className="text-sm text-[var(--color-mocha-subtext1)]">
                Welcome to your shared Client Portal. Here you can review technical audit progress,
                export shared findings, and collaborate with your agency.
              </p>
            ) : null}
            {step === 1 ? (
              <div className="text-sm space-y-1">
                <label htmlFor="portal-brand-name" className="block">
                  Brand / business name
                </label>
                <input
                  id="portal-brand-name"
                  className="w-full rounded border border-[var(--color-mocha-surface1)] bg-[var(--color-mocha-surface0)] px-3 py-2"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                />
              </div>
            ) : null}
            {step === 2 ? (
              <p className="text-sm text-[var(--color-mocha-subtext0)]">
                Scheduled social posts are <strong>approved by default</strong> so campaigns stay on
                time. You can disapprove or leave edit notes on any post before it publishes.
              </p>
            ) : null}
            {step === 3 ? (
              <p className="text-sm text-[var(--color-mocha-subtext0)]">
                If your agency sets up a custom email sending domain for your brand, they&apos;ll
                share simple DNS records to add with your domain registrar.
              </p>
            ) : null}
            {step === 4 ? (
              <p className="text-sm text-[var(--color-mocha-green)]">
                You&apos;re all set{brand ? ` — ${brand}` : ""}. Open your portal to view site
                health trends and shared findings.
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                Back
              </Button>
              {step < STEPS.length - 1 ? (
                <Button type="button" onClick={() => setStep((s) => s + 1)}>
                  Continue
                </Button>
              ) : (
                <Button asChild>
                  <Link to="/portal">Enter portal</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
