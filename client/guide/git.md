# Working with git

On a Handroll that keeps versions in git, every app has its own repo and every version is a commit on its `main` branch. `get_app` shows `"git"`: `{head, error}` when this Handroll keeps git, `null` when it does not.

**The repo holds the app's files and nothing else.** Read this before you clone:

- Every file in the tree is a file of the app, at the path it is served from. `index.html` at the root is `/`.
- No `.gitignore`, no dot files, no dot directories, no `node_modules/`, no notes to yourself.
- No symlinks and no submodules. An executable file is stored as a plain file.
- None of the platform's paths (`api/`, `auth/`, `_handroll/`, `sw.js`, `manifest.webmanifest`, `icon.svg`, the icons).
- Limits, as for `write_app_files`: 25 MB a file, 50 MB for all files together, 2,000 files, and 1 GB of new files an account a day (`rate_limited` past it).
- Keep sources and build tools **outside the clone** and build into it. To keep a stray file out of git, list it in `.git/info/exclude`, which is never pushed.

## When to use it

git for many or large files (one `write_app_files` call carries about 3 MB) or tooling. Every version `write_app_files` makes is also a commit, so mix them: after `write_app_files`, `git pull` before you go on in a clone.

## The cycle

1. **`git_token`** with `write: true`: `{remote, token, scope, expires, branch, head, message}`. The token works for one hour, for this one repo; `message` has the exact commands. The default `write: false` can only clone and fetch.
2. **Clone, commit, push to `main`.** The token goes in a header for that one command:

   ```sh
   git -c http.extraHeader="Authorization: Bearer <token>" clone <remote> <folder>
   git add -A && git commit -m "Add the week view"
   git -c http.extraHeader="Authorization: Bearer <token>" push origin HEAD:main
   ```

   The clone holds the draft's files, else the live version's. Only `main` is read.
3. **`git_sync`.** A push changes nothing by itself: until you call it, the draft, the preview and the live app are what they were. It makes the head commit's files the draft's **whole** file list (a file deleted in git is deleted from the draft) and returns `"synced"`, or `"unchanged"` when `main` is already the newest version.
4. **`preview_app`**, look, then **`publish_app`**, as in the preview cycle above.

**The token is a credential.** Pass it only in `http.extraHeader` on the command line. Never put it in the remote URL, in `.git/config`, in a file or a record, and never show it to the user.

## When a push is refused

`git push` succeeds for any tree. `git_sync` checks the rules: a commit that breaks one writes nothing and answers `invalid` with the file in `field`, such as `"field": "files..gitignore"` (`files` when all files together pass 50 MB). Fix it in a new commit (`git rm --cached .gitignore`, commit, push) and call `git_sync` again. Other answers:

- **`invalid` with `field` `files`, saying to push in smaller commits:** one sync reads at most 300 added or changed files.
- **`upstream`:** the git service did not answer. Call again.
- **`conflict`:** the draft changed while you synced. Call `git_sync` again.
- **`conflict` from `publish_app`:** `main` holds a commit that is not the draft. `git_sync`, preview, publish. Publishing an earlier `version` is not held up.

If `write_app_files` writes while a pushed commit is unsynced, `main` goes back to the draft's files: your commit is no longer what `main` holds. `git pull`, redo the change on top, push and `git_sync`.

## What `get_app` shows

Each of `versions` has `commit`, the commit that holds exactly that version's files. A draft's `commit` moves with each write to it; a published version's never changes. `null` means none yet: the version predates git here, its commit failed (`git.error` says so; the version still works and Handroll retries) or is still being made, which shows within minutes.

## When this Handroll keeps no git

`get_app` shows `"git": null`, every `commit` is `null`, and `git_token`, `git_sync` and `duplicate_app` answer the following. Retrying does not help; use `write_app_files`.

```json
{"error": {"code": "conflict", "message": "This Handroll does not keep app versions in git, so there is nothing to clone, push to or copy from. Upload files with write_app_files; versions, publishing and going back to an earlier version work without git.", "feature": "git"}}
```

## Copying an app

`duplicate_app` makes a new app whose first draft holds the files of the source's **live** version, with the same kinds and grants.

- **Not copied:** the records (the copy starts empty), what the script may do (a copied `script.js` runs nothing until you ask for `script_grants` and the user approves), the devices it is installed on, and the history: the copy's repo starts with one commit.
- **Routines are copied, with no agent doing them.** `claim_routine` the ones you will do.
- **The source must have been published**, else `conflict`.
