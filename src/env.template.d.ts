// The deployed config (the top level of wrangler.jsonc) has no Artifacts binding; the "dev" env has one, for the
// local simulator. `wrangler types` therefore makes `REPOS` optional. Nothing reaches for it unless `artifactsOn`
// (src/core/git.ts) says it is there, so the types say it is, and the code and its tests read as they were written.
interface Env {
  REPOS: Artifacts;
}
declare namespace Cloudflare {
  interface Env {
    REPOS: Artifacts;
  }
}
