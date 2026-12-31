// The deployed config (the top level of wrangler.jsonc) has no Artifacts binding; the "dev" env has one, for the
// local simulator. `wrangler types` therefore makes `REPOS` optional. Nothing reaches for it unless `artifactsOn`
// (src/core/git.ts) says it is there, so the types say it is, and the code and its tests read as they were written.
//
// The same for the vars: the top level names BASE_HOST alone, and the build gives every other var its default
// (DEFAULT_VARS in vite.config.ts), so the Worker always sees each one as a string.
//
// And for three secrets: the top level requires SETUP_SECRET alone, and the deploy gives a Worker the others
// (scripts/deploy.mjs).
//
// BROWSER, Browser Run (src/core/browser.ts), is optional so a Handroll whose owner removed the binding still
// type-checks; a run of a draft then answers that there is no browser.
//
// COUNTERS, the product counters' Analytics Engine dataset (src/core/counters.ts), is not in this wrangler.jsonc, so
// this Handroll counts nothing. It is declared optional so the code that counts still type-checks; add the binding to
// turn counting on.
interface Env {
  REPOS: Artifacts;
  COUNTERS?: AnalyticsEngineDataset;
  BROWSER?: BrowserRun;
  SUPER_HOST: string;
  ENV_SUFFIX: string;
  RP_ID: string;
  APPROVAL_VIEW: string;
  PASSKEY_SIGNAL: string;
  VAPID_SUBJECT: string;
  COMMIT: string;
  AI_GATEWAY: string;
  ARTIFACTS: string;
  TWA_PACKAGE: string;
  TWA_SHA256_FINGERPRINTS: string;
  TWA_PREFER_PLAY: string;
  IOS_APP_IDS: string;
  POLICIES: string;
  TERMS_START: string;
  ABUSE_EMAIL: string;
  PLAY_LINK: string;
  TESTFLIGHT_LINK: string;
  REVIEW_OWNER: string;
  STORE_CHECK: string;
  BILLING: string;
  STRIPE_PRICES: string;
  STRIPE_PORTAL: string;
  BILLING_GRACE_DAYS: string;
  STRIPE_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  REVIEW_CODE?: string;
  TURNSTILE_SITE_KEY: string;
  CLAUDE_LISTING: string;
  CHATGPT_LISTING: string;
  MUSE_CLIENT_ID: string;
  TURNSTILE_SECRET?: string;
  OPENAI_APPS_CHALLENGE?: string;
  // The iOS app's push key (APNs): the .p8 key's text, its key ID and the team ID. Empty: nothing is sent to iOS devices.
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  SECRETS_KEY: string;
}
declare namespace Cloudflare {
  interface Env {
    REPOS: Artifacts;
    COUNTERS?: AnalyticsEngineDataset;
    BROWSER?: BrowserRun;
    SUPER_HOST: string;
    ENV_SUFFIX: string;
    RP_ID: string;
    APPROVAL_VIEW: string;
    PASSKEY_SIGNAL: string;
    VAPID_SUBJECT: string;
    COMMIT: string;
    AI_GATEWAY: string;
    ARTIFACTS: string;
    TWA_PACKAGE: string;
    TWA_SHA256_FINGERPRINTS: string;
    TWA_PREFER_PLAY: string;
    IOS_APP_IDS: string;
    POLICIES: string;
    TERMS_START: string;
    ABUSE_EMAIL: string;
    PLAY_LINK: string;
    TESTFLIGHT_LINK: string;
    REVIEW_OWNER: string;
    STORE_CHECK: string;
    BILLING: string;
    STRIPE_PRICES: string;
    STRIPE_PORTAL: string;
    BILLING_GRACE_DAYS: string;
    STRIPE_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    REVIEW_CODE?: string;
    TURNSTILE_SITE_KEY: string;
    CLAUDE_LISTING: string;
    CHATGPT_LISTING: string;
    MUSE_CLIENT_ID: string;
    TURNSTILE_SECRET?: string;
    OPENAI_APPS_CHALLENGE?: string;
    APNS_KEY?: string;
    APNS_KEY_ID?: string;
    APNS_TEAM_ID?: string;
    VAPID_PUBLIC_KEY: string;
    VAPID_PRIVATE_KEY: string;
    SECRETS_KEY: string;
  }
}
