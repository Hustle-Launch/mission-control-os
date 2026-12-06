import { describe, expect, test } from "bun:test";
import {
  clampOnboardingStep,
  ONBOARDING_DONE_STEP,
  planOnboardingTransition,
  resolveAgencyNameDraft,
  validateSendingDomain,
  validateSiteOriginUrl,
} from "../src/lib/onboarding-logic";

describe("onboarding-logic pure helpers", () => {
  test("clampOnboardingStep bounds undefined, negative, float, and overflow values to 0..7", () => {
    expect(clampOnboardingStep(undefined)).toBe(0);
    expect(clampOnboardingStep(null)).toBe(0);
    expect(clampOnboardingStep(-3)).toBe(0);
    expect(clampOnboardingStep(3.8)).toBe(3);
    expect(clampOnboardingStep(8)).toBe(7);
    expect(clampOnboardingStep(99)).toBe(7);
  });

  test("resolveAgencyNameDraft preserves user edits once dirty", () => {
    expect(
      resolveAgencyNameDraft({
        dirty: false,
        current: "My Agency",
        agencyName: "Acme SEO",
        orgName: "Org Name",
      }),
    ).toBe("Acme SEO");

    expect(
      resolveAgencyNameDraft({
        dirty: true,
        current: "Custom Typing",
        agencyName: "Acme SEO",
        orgName: "Org Name",
      }),
    ).toBe("Custom Typing");
  });

  test("validateSiteOriginUrl normalizes scheme and rejects invalid origins", () => {
    expect(validateSiteOriginUrl("acme.com/about")).toEqual({
      ok: true,
      origin: "https://acme.com",
    });
    expect(validateSiteOriginUrl("https://sub.acme.co.uk/")).toEqual({
      ok: true,
      origin: "https://sub.acme.co.uk",
    });
    expect(validateSiteOriginUrl("not a domain").ok).toBe(false);
    expect(validateSiteOriginUrl("ftp://acme.com").ok).toBe(false);
    expect(validateSiteOriginUrl("mailto:foo@bar.com").ok).toBe(false);
    expect(validateSiteOriginUrl("my.proto://acme.com").ok).toBe(false);
    expect(validateSiteOriginUrl("https://.com").ok).toBe(false);
    expect(validateSiteOriginUrl("https://user:pass@acme.com").ok).toBe(false);
    expect(validateSiteOriginUrl("").ok).toBe(false);
  });

  test("validateSendingDomain & Step 3 domain validation reject schemes and invalid hosts", () => {
    expect(validateSendingDomain("MAIL.Acme.com.")).toEqual({
      ok: true,
      domain: "mail.acme.com",
    });
    expect(validateSendingDomain("https://mail.acme.com").ok).toBe(false);
    expect(validateSendingDomain("localhost").ok).toBe(false);

    const badStep3 = planOnboardingTransition({
      step: 3,
      kind: "save",
      isAdmin: true,
      agencyName: "Acme",
      domain: "https://mail.acme.com",
      siteOrigin: "",
      projectName: "",
    });
    expect(badStep3.validationError).toBeDefined();
    expect(badStep3.shouldProvisionDomain).toBe(false);
    expect(badStep3.nextStep).toBe(3);

    const goodStep3 = planOnboardingTransition({
      step: 3,
      kind: "save",
      isAdmin: true,
      agencyName: "Acme",
      domain: "mail.acme.com",
      siteOrigin: "",
      projectName: "",
    });
    expect(goodStep3.validationError).toBeUndefined();
    expect(goodStep3.shouldProvisionDomain).toBe(true);
    expect(goodStep3.nextStep).toBe(4);
  });

  test("Skip NEVER creates records, and non-admin members never call Admin-only mutations", () => {
    const skipStep4 = planOnboardingTransition({
      step: 4,
      kind: "skip",
      isAdmin: true,
      agencyName: "Acme",
      domain: "mail.acme.com",
      siteOrigin: "https://acme.com",
      projectName: "Q1 SEO",
    });
    expect(skipStep4.nextStep).toBe(5);
    expect(skipStep4.remoteStep).toBe(5);
    expect(skipStep4.shouldCreateSite).toBe(false);
    expect(skipStep4.shouldCreateProject).toBe(false);
    expect(skipStep4.shouldProvisionDomain).toBe(false);

    const memberStep0 = planOnboardingTransition({
      step: 0,
      kind: "save",
      isAdmin: false,
      agencyName: "",
      domain: "",
      siteOrigin: "",
      projectName: "",
    });
    expect(memberStep0.validationError).toBeUndefined();
    expect(memberStep0.shouldPersistAgencyName).toBe(false);
    expect(memberStep0.remoteStep).toBeNull();
    expect(memberStep0.nextStep).toBe(1);

    const memberFinish = planOnboardingTransition({
      step: 7,
      kind: "finish",
      isAdmin: false,
      agencyName: "Acme",
      domain: "",
      siteOrigin: "",
      projectName: "",
    });
    expect(memberFinish.remoteStep).toBeNull();

    const adminFinish = planOnboardingTransition({
      step: 7,
      kind: "finish",
      isAdmin: true,
      agencyName: "Acme",
      domain: "",
      siteOrigin: "",
      projectName: "",
    });
    expect(adminFinish.remoteStep).toBe(ONBOARDING_DONE_STEP);
  });

  test("Save on Step 3/4/6 respects blank optional inputs and validates bad site URL", () => {
    const blankStep4 = planOnboardingTransition({
      step: 4,
      kind: "save",
      isAdmin: true,
      agencyName: "Acme",
      domain: "",
      siteOrigin: "   ",
      projectName: "",
    });
    expect(blankStep4.shouldCreateSite).toBe(false);
    expect(blankStep4.nextStep).toBe(5);

    const badStep4 = planOnboardingTransition({
      step: 4,
      kind: "save",
      isAdmin: true,
      agencyName: "Acme",
      domain: "",
      siteOrigin: "localhost",
      projectName: "",
    });
    expect(badStep4.validationError).toBeDefined();
    expect(badStep4.shouldCreateSite).toBe(false);
    expect(badStep4.nextStep).toBe(4);
  });
});
