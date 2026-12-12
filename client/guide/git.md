# Working with git

On a Handroll that keeps versions in git, every app has its own git repo and every version is a commit on its `main` branch. You can clone it, work with your own tools, push, and turn the push into the draft. `get_app` tells you whether this Handroll does: `"git"` is `{head, error}` when it does and `null` when it does not.

**The repo holds the app's files and nothing else.** This surprises agents, so read it before you clone:

- Every file in the tree is a file of the app, at the path it is served from. `index.html` at the root of the repo is `/`.
- No `.gitignore`, no dot files and no dot directories (`.github/`, `.vscode/`), no `node_modules/`, no notes to yourself. A path that starts with a dot is refused, like any path `write_app_files` would refuse.
- No symlinks and no submodules. An executable file is stored as a plain file.
- None of the platform's paths (`api/`, `auth/`, `_handroll/`, `install`, `share`, `sw.js`, `manifest.webmanifest`, `icon.svg`, the platform's PNG icons).
- The same limits as `write_app_files`: 10 MB a file, 25 MB for all files together, 2,000 files.
- So keep sources, build tools and scratch files **outside the clone**, and build into it. To keep git from adding a stray file, list it in `.git/info/exclude`, which is never pushed.

## When to use it

- **`write_app_files`** for most work: a few files, a small fix with `edits`. One call, no token.
- **git** when there are many files or large ones (one `write_app_files` call carries about 3 MB), when you build with real tooling on your own machine, or when you want to read how an app changed (`git log`, `git diff`).

Both write the same draft. Every version `write_app_files` makes is also a commit, so you can mix them: after `write_app_files`, `git pull` before you go on in a clone.

## The cycle

1. **`git_token`** with `write: true` returns `{remote, token, scope, expires, branch, head, message}`. The token works for one hour, for this one repo. `message` has the exact commands.
2. **Clone**, passing the token in a header for that one command:

   ```sh
   git -c http.extraHeader="Authorization: Bearer <token>" clone <remote> <folder>
   ```

   The clone holds the draft's files when the app has a draft, otherwise the live version's.
3. **Change, commit, push to `main`**, from inside the folder:

   ```sh
   git add -A && git commit -m "Add the week view"
   git -c http.extraHeader="Authorization: Bearer <token>" push origin HEAD:main
   ```

   Only `main` is read. Other branches are ignored.
4. **`git_sync`**. A push changes nothing by itself: Handroll does not watch the repo, so until you call `git_sync` the draft, the preview and the live app are what they were. `git_sync` makes the head commit's files the draft's **whole** file list (a file you deleted in git is deleted from the draft; a draft is started if there is none) and returns `{status, commit, app, message}`: `"synced"`, with the app's files as `write_app_files` lists them, or `"unchanged"` when `main` is already the newest version. The first line of your commit message becomes the version's note unless you pass `note`.
5. **`preview_app`**, look, then **`publish_app`**, exactly as in the preview cycle above. `publish_app` publishes the draft as Handroll holds it, so a push you have not synced is not published: while `main` holds a commit that is not the draft, publishing the draft is refused (below) until you call `git_sync`.

**The token is a credential.** Pass it only in `http.extraHeader` on the command line, as above. Never put it in the remote URL, in `.git/config`, in a file or a record, and never show it to the user. With `write: false` (the default) `git_token` gives a token that can only clone and fetch. A write token gives you no more than `write_app_files` does: files into a draft. Publishing keeps its own approval.

## When a push is refused

`git push` itself succeeds for any tree. The rules are checked by `git_sync`, and a commit that breaks one does not become a draft:

```json
{"error": {"code": "invalid", "message": "\".gitignore\" is not a path an app can hold. A path is relative, like \"index.html\" or \"js/app.js\": letters, digits, \".\", \"_\", \"-\", \"@\" and \"+\", no leading slash, no \"..\" and no name that starts with a dot", "field": "files..gitignore"}}
```

`field` is `files.<path>`: the file that broke a rule, and `message` says which (a path an app cannot hold, a path that belongs to the platform, a symbolic link, a git submodule, or a file over 10 MB). When all files together pass 25 MB, `field` is `files`. Nothing was written. Fix it in a new commit (`git rm --cached .gitignore`, commit, push) and call `git_sync` again. Other answers:

- **`invalid` with `field` `files`, saying to push in smaller commits:** one sync reads at most 300 added or changed files. Push part of the change, `git_sync`, then the rest.
- **`upstream`:** the git service did not answer. Nothing changed; wait and call again.
- **`conflict`:** the draft changed while you synced (another `write_app_files`). Call `git_sync` again.

And from `publish_app`, when you pushed and did not sync:

```json
{"error": {"code": "conflict", "message": "Files were pushed to this app with git (commit 3f2a91c) and have not been taken into the draft, so publishing now would leave them out. An agent takes them in with git_sync; then publish. To publish the draft as it is instead, change any file with write_app_files first: that puts the repo back on the draft.", "unsynced": "3f2a91c…", "commit": "9b1d04e…"}}
```

`unsynced` is the commit `main` holds and `commit` the draft's. Call `git_sync`, preview, and publish again. Going back to an earlier version (`publish_app` with `version`) is not held up by a push.

If `write_app_files` writes files while a pushed commit is still unsynced, Handroll's next commit puts `main` back on the draft's files: your commit stays in the history but is no longer what `main` holds. `git pull`, redo the change on top, push and `git_sync`.

## What `get_app` shows

- Each of `versions` has `commit`: the commit that holds exactly that version's files. A draft's `commit` moves with each write to it; a published version's never changes. `null` means the version has no commit yet: it was written before this Handroll kept git, its commit failed, or its commit is still being made. `git.error` in `get_app` says when one failed; a commit still being made shows up within a few minutes.
- `git.head` is the newest version's commit. `git.error` says why the newest version has no commit when the last try failed. The version is saved and works all the same, and Handroll tries again by itself; `git_token` and `git_sync` also catch it up.
- When publishing needs the user's approval, the request is held to the version's files and to its commit. The user sees what changes, file by file. If you change the draft before they decide, approving is refused: ask again.

## When this Handroll keeps no git

The feature can be switched off. Then `get_app` shows `"git": null`, every `commit` is `null`, and `git_token`, `git_sync` and `duplicate_app` answer:

```json
{"error": {"code": "conflict", "message": "This Handroll does not keep app versions in git, so there is nothing to clone, push to or copy from. Upload files with write_app_files; versions, publishing and going back to an earlier version work without git.", "feature": "git"}}
```

That is not a fault and retrying does not help. Use `write_app_files` for everything; versions, preview, publishing and rollback are the same.

## Copying an app

`duplicate_app` (`app` is the source's slug; `slug` and `name` are the copy's; `icon`, `accent` and `about` default to the source's) makes a new app whose first draft holds the files of the source's **live** version, with the same kinds and grants. It needs the user's approval like `create_app`, and the page tells them it is a copy and that the records are not copied.

- **Not copied:** the records (the copy starts empty), what the script may do (a copied `script.js` runs nothing until you ask for `script_grants` on the copy and the user approves), the devices it is installed on, the version list in `get_app`, and the git history: the copy's repo starts with one commit, its version 1.
- **Routines are copied, with no agent doing them.** Once the copy exists, `claim_routine` the ones you will do on it, as when the user hands you a routine.
- **The source must have been published**, else `conflict`: publish it first.
- The copy has a draft and nothing live. `preview_app` it, then `publish_app`.
