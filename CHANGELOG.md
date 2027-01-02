# Changelog

What changed in Handroll, newest first. Each entry is also the message of the commit that brought it.

## A plainer approval screen, and Undo only where it works

A request from an agent now says in large, plain lines what it lets an app do, with Approve and Don't allow at the foot of the screen. Everything the app may do, each website and every warning is in sight. The rest is under "More about this". The notification no longer carries the agent's own reason. Undo is offered only on an item's last change, and a refusal says in plain words which item got in the way.

If you deployed before this: there is no migration and no new secret.

## Sore Thumb, and a count of front page openings

Explore has a new party game, Sore Thumb, for one phone and three to twelve people. Everybody sees the same secret word but one, and the others try to find out who that is.

If your Handroll has a `COUNTERS` dataset, which the template leaves out, each opening of the front page by someone not signed in is now counted, with the label of the link they came by and the kind of device. Nothing tells one visitor from another. Without `COUNTERS`, nothing is counted.

If you deployed before this: there is no migration and no new secret.

## Short addresses for each channel

`/tiktok`, `/instagram`, `/youtube`, `/x`, `/bluesky` and `/reddit` on your super app's host now lead to its front page, with the channel's name in the address, as in `/?ref=tiktok`. The hosted Handroll uses them to count sign-ups by channel. Your own front page does not pass the name on, so nothing is counted there.

If you deployed before this: there is no migration and no new secret.

## Paid plans that keep what was paid for

Paid plans can be switched on: with `BILLING` on, Handroll sells Hobby and Pro. Leave it empty, the default, and nothing is for sale and every account keeps the limits it had. With it on, however a subscription ends, its plan stays until the end of the period that was paid for, unless the money went back. The plan is read from paid invoices, and every five minutes the server looks for payments whose event never came. A subscription that renews with no card to charge is cancelled, and so is one bought with a code whose coupon names no product. Help says how many apps and people each plan holds, and what holds without plans.

If you deployed before this: there is no migration and no new secret or var. If you have `BILLING` on, let the key in `STRIPE_KEY` also read Coupons, Promotion codes and Customers before you deploy.

## The iPhone app shows how to connect an agent

The iPhone app now shows the steps for connecting each agent, with the address to copy. Only opening the agent and approving it are in the browser. "Install" says "Add to Home Screen" there, which is what it leads to.

If you deployed before this: there is no migration and no new secret.

## The iPhone app's buttons open the browser

"Connect in your browser" and "Get it in your browser" in the iPhone app led back to the screen they were on. They now open the browser, in the app people already have: it needs no new version.

If you deployed before this: there is no migration and no new secret. `open.<your apps' domain>` is now Handroll's own; no app ever had it.

## Your apps, made to order

Handroll's headline is now "Your apps, made to order." Somebody with no app yet reads it on their first screen, and the README and the front page's footer say it too. It was "Software made just for you."

If you deployed before this: there is no migration and no new secret.

## Try pages: an app anyone can open with no account

An admin can let an account ask for try pages: one of its apps at `/try/<name>`, for anyone to use with no account, with sample records from its `sample.json`. Each page waits for the admin's passkey at `/try-pages`, unless the admin chooses not to be asked for that account, and comes down with one press. No account may ask until you say so.

If you deployed before this: the migration `0025_try_pages.sql` adds two tables and a column, and there is no new var or secret. The version before works on the new database, and serves no try page. Before going back to it, end the role at `/try-pages`, or its pages are live again when you go forward.

## An app as an Android app of your own

The owner of an app can make an Android app of it, with its own name and icon, to upload to Google Play. Its page in Handroll has a new row, "Android app". Your browser fills in a ready-made app and signs it with a key that it makes and you keep: Handroll stores the app's ID and certificates, never the key. It needs a computer and a Google Play developer account, and with paid plans on, the Pro plan.

The app's address then answers `/.well-known/assetlinks.json` to anyone, with the ID and certificates. So a stranger can learn that an app you did this with exists. For every other app the answer is the same 404 as before.

An app your agent makes now starts in Review mode: it shows you, and nobody you share it with, a small tab for sending your agent a note with a picture of the screen. Turn it off from the tab itself or on the app's page. Ready-made apps, copies and apps you have already keep what they had. The tip that suggested Review mode is gone.

When a new app goes live, you get one notification with its icon. An app's page says which agent last worked on it, and when. When you let a paused agent go on, its hourly limit stays lifted for 24 hours, not only until midnight UTC.

Saves made offline go out by themselves once there is a connection, and one that hangs no longer holds back the rest. An app's own sound and video files can be played in parts, as Safari asks for them. Every installed app gets one update for these.

Someone who signs up from a copy link, an idea or the connect steps ends at what they came for.

On trial: an app can have a home screen widget in Handroll's Android app, a few lines of its records with a button beside each. An agent asks for it only when you want one, and it always waits for your approval.

An agent that publishes an app you have on no device yet is now given the app's install link and told to hand it to you, in any chat. `get_app` has the link too, as `install_url`. No agent is told what Handroll costs any more; the pages for people still say it.

The steps for connecting ChatGPT name its menu as it is now. The new var `CHATGPT_LISTING` is for a Handroll with a page in ChatGPT's plugin directory, and may stay empty.

If you deployed before this: the migration `0024_exported_apps.sql` adds one table, and there is no new secret. The version before works on the new database, but cannot delete for good an app that has an Android app, nor its owner's account. Going back to it also stops the addresses vouching for the Android apps, which then show an address bar. It ends no widget's key either: before you go forward again, set `revoked` on the `app_tokens` of type `widget` and `widget_link`.

## What a device keeps is kept for each person, and more for 3D

When two people use one browser, the second no longer sees offline what the first had opened in an app: records and files kept on the device are shown only to the person known to have received them. One whose reader is not known is shown only where it can be just one person's. After a sign-in whose name the device could not learn, an app shows nothing kept until it has heard from the server once.

A page written without a `<head>` tag, as finished games often are, now works offline, can save with Handroll, and gets the app's colour and icon. Every installed app gets one update for this.

`three-addons@0.187.0` is a new library beside `three`. It reads models compressed with Draco or Meshopt and models with their pictures inside, draws KTX2 pictures, and adds glow, soft shadows, light for metal and orbit controls.

A game made with Godot 4 or Unity 6 now fits: the guide has steps for each. A Godot game's engine file is over the 25 MB a file may hold, so it is packed, and a few lines in the page unpack it.

One `put` takes at most 4 MB of records, or 2 MB with an idempotency key, and a larger one is refused with a 413. A page of records, a search, the feed and an export's reads end at 4 MB, so a page may hold fewer records than its limit: only a `cursor` of `null` is the end. A search has a `cursor` too. If a script or agent of yours takes a short page for the last one, change it before you deploy.

The server can hand an app a whole kind of records and then only what changed, at `/api/changed`, and the offline worker keeps it. Nothing in the data client uses it yet.

A notification shows Handroll's icon where Android showed a grey letter. Stowaway no longer misses records when a page ends early; copies already added change only when they are updated.

If you deployed before this: the migration `0023_widget_keys.sql` adds a column for home screen widgets, which nothing uses yet, and there is no new secret. The version before works on the new database. Two vars are new and empty by default, `PLAY_LINK` and `TESTFLIGHT_LINK`: with your own phone apps, Settings links to them, and Home offers somebody new the Android one, once. Going back to the version before stops serving `three-addons`, so an app that loads it may not start, also where it is installed. It also shows one person's kept records to another on a shared browser again.

## Pictures from four sites only, and easier installs and sign-up

An app's page shows a picture from another site only when it comes from `i.ytimg.com`, `image.tmdb.org`, `thumb.wikimedia.org` or `upload.wikimedia.org`; the list is `IMAGE_SITES` in `src/contract.ts`. A picture's address can carry a record out, and any site was allowed before. Pictures from other sites that nobody saved into the app go blank, and so do street maps made of another site's tiles. A page also shows no file in a frame, an `object` or an `embed`, its own files included: use the pdfjs library for a PDF. `write_app_files` and `git_sync` tell an agent of each such picture and frame, and `import_pictures` saves pictures into an app's records.

An app opened in a phone's browser offers to go on the Home Screen the first two times, and each app under "Shared with you" has an Install button. A link that shares an app or gives a copy shows the app's icon, name and description when it is pasted in a chat; a link that was used, cancelled or has run out shows none of them.

While sign-up is open, "Create an account" is a full button on the sign-in screen, first for someone new.

In the iPhone app, Home shows somebody with no agent and no app five ready-made apps, and "Get it in your browser" opens one there to add it. The question about notifications also opens for somebody with an agent and no app, and in the iPhone app on the first visit. In Settings, somebody in their first four weeks can turn on tips as notifications wherever the device can have them, and doing so asks the device at once.

Removing or replacing a connection, or removing an account, now also asks the service to end the access it gave, where the service publishes an address for that. When it does not confirm it for a connection, Settings says where to end it; whoever removes an account is told beforehand to end the access at the services too. A connection that shares its sign-in with another is left alone, and Settings says so. This is tested only against stand-ins for a service.

After you approve a request other than a publish, the page tells you to let your agent know, with words to copy. An agent whose client hears nothing once its reply has ended is told to stay for the answer: `get_approval` waits up to 24 seconds for it while the request is less than three minutes old.

A script's `ctx.records.list` refuses `where`, `sort` and `total` with a 400. Until now it ignored them and gave every record. If a script of yours passes one, take it out before you deploy.

A new icon has at most 60 elements and one `clipPath`, and no filters, masks or `<use>`, which could take a request's whole CPU limit to draw. An icon that an app already has is kept.

Every answer of an app host carries `Cross-Origin-Resource-Policy: same-origin` and `X-Content-Type-Options: nosniff`, so the pages of one app can no longer load another app's files. Files under `_expo/static/` are checked for a new version like every other file.

Branch Line, open in two windows on one phone, no longer writes one railway over another. Morsel no longer asks for a link to a photo in a new recipe, and shows a recipe's letter where a picture does not load. Offcuts and Ever After have a layout for large text on a phone. Fusebox, Hush, Nines, Pawnroll, Scout, Stowaway and Whereabouts fit narrow windows better, Marmalanche, Quicklime and Trolley have small mends, and Patience says “No way to win” when a game is lost. Copies already added change only when they are updated.

The super app keeps its own files in a cache named by what is in them, so a deploy brings changed brand files to installs that exist and drops the files of past builds.

If you deployed before this: there is no migration, var or secret.

## Every finished example on Explore

Explore has 34 more apps to add as they are: games, among them pool, chess and gin rummy, and apps for spending, training, habits, trips, chores, shopping and reading. Only Marble stays off it, a first 3D scene for agents to start from. There is a new tag, Sound.

If you deployed before this: there is no migration, var or secret.

## Sign-up with a number of spots, and updates while an app loads

Open sign-up has a number of spots in place of a daily cap: how many accounts may be made without an admin's invite, in all, 100 at first. Open sign-up and links to a shared app both take one, removed accounts keep theirs, and an admin's invite takes none. When all are taken, new people get the waitlist until the admin raises the number, and the admin's devices are told at 80% and at the last. An account that came by a share link can no longer bring in new accounts with links of its own.

An account made from now on without an admin's invite may add 20 MB to the database in its first five days, its indexes and history included and the pictures in its records not, so long texts reach it much sooner than their own size. Past that a write is refused with a 429 that says why, and an app keeps its save on the device and sends it when the five days are over, though the owner has 1 MB more for undo and small changes to an app, and can always remove one. Its scripts then do not run on a schedule or after a record changes. For every account, the logs of a script's runs and of its requests now count towards the 100 MB of history an account may write in a day. Past it, a run is kept without its logs, and a script's request gets a 429 and is not sent. The admin's devices are now told too when the database passes 1 GB, and again at 3 GB.

Many usernames that pass for a well-known company, a bank or a public office cannot be taken, nor can any with "handroll" in it. Accounts that have one keep it. The check that someone joining is a person can be tried again when it did not load, and says what may be in its way.

"New version ready. Tap to reload." works while the app is still loading: in Chromium a request made at that moment could leave the old version in place. The notice of a refused save, which a page that keeps reloading is given three times at most, is no longer used up by pages with no `write-failed` handler. `settle@1.0.1` also holds the buttons against a tap that a busy page hears of late.

On the Apps screen, the tile of an app of your own says what the app does when a mouse rests on it, when keyboard focus stays on it or when a finger holds it. Admin opens on an overview: totals, the change since the week before, the newest feedback and what waits for the admin. People, invites, the waitlist and feedback each have a searchable list of their own, all but the waitlist with filters.

There are five more examples, not on Explore yet: a 3D pool table, a mountain road to race, a trip planner, a falling-sand laboratory and a reading log. Daily Links has more layouts from January 18, and several examples have small repairs.

If you deployed before this: the migration `0022_signup_spots.sql` only adds a column, and there is no new var or secret. The accounts already made by open sign-up or a share link count as taken spots, and the daily cap is not carried over: with 100 of them or more, raise the number in Admin to let anyone in without an invite. Before you go back to the version before, close sign-up: that version knows only the daily cap, so an open door would let in more people than the number of spots. Links to a shared app still make accounts there, up to five for each owner.

## A notice of new versions, limits on agents, and 31 more examples

An app that is open when a new version goes live now says so itself: "New version ready. Tap to reload." It shows when the app is opened or comes back to the front, whatever the app's own code draws, and asks first when something typed is not saved. `update-ready` no longer fires, and an app needs no notice of its own.

The owner chooses which apps each connected agent can reach, and can undo everything one agent call wrote in one step. New code for an app that keeps agents out waits for the owner. Sharing an app shuts the owner's own agents out unless the owner turns them back on, and Handroll now says so. A new version that waits for the owner's approval can no longer be approved before a change to the app's kinds that waits too.

Deleting for good, removing an app and exporting ask for the passkey again. A recovery link waits 24 hours, and Home lets the account refuse it. "Sign out everywhere" can also end installed apps and agents.

`import_pictures` saves pictures from public addresses for an app's records, up to 200 addresses a day, and never fetches from a private address. The guide has a part on bringing an app or a finished game that already exists, and says how an app keeps a save that crossed another one, was refused or waited offline. What Handroll says of uploaded files tells what cannot work from what to check, reads pages of up to 10 MB, and names `/api` paths that nothing answers. `run_preview` and a script's dry run say how old the draft's copy of the records is. Errors met in a draft no longer count against the live app. An app may keep no records (`kinds: []`).

Explore has tags, and a first message to finish for each kind of app. Join, Sign in, Explore and its ideas have their own titles, descriptions and addresses, and an unknown idea answers 404. `/help` links to a list of every help page. There are 31 more examples, most of them not on Explore yet, and Daily Links has a table for the people it is shared with. `settle@1.0.0` keeps a game's result on the screen until the player stops tapping.

The cron logs an error when the database passes 1 GB, and again at 3 GB. The dependencies with open security alerts are updated.

A change to the terms can be announced ahead of the day it starts, which `TERMS_START` holds. Leave it out, and nobody is told anything. With `BILLING` on, checkout takes codes, and the admin can give months of a plan. Leave it empty, the default, and none of this is there.

If you deployed before this: the migrations `0018_error_previews.sql`, `0019_agent_reach.sql`, `0020_picture_imports.sql` and `0021_agents_kept_out.sql` only add, and there is no new secret. The version before works on the new database, but it does not know the limit on an agent's apps: after a rollback, a limited agent reaches every app until you go forward again, and one that connects anew in between keeps every app after that too. Check what each agent can reach once you are forward again.

## Approvals that say what they cannot show, and games with sound

While an app's script may contact a site, every new version of `script.js` waits for the owner before it goes live: a first version, a copy and a return to an earlier version too, and with approval for publishing turned off. The page of the request lists the sites the new code can reach, with the name of the key it may use. The approval of the grant showed no code, so the yes is now given to the code itself. Under the changes, any approval of a new version also names the changed files whose lines it does not show, those that can run first. A text file among them opens on the page as plain text.

A text pattern in a kind's schema now runs in linear time, on RE2JS, so no pattern can hold up the server. It has no lookahead, lookbehind or backreferences, and a large counted repeat such as `^.{1,500}$` is refused: use `maxLength`. A kind stored earlier with such a pattern keeps working without that one rule, and `get_app` lists it under `rules_not_applied`. A write whose patterns would take too much work is refused as a whole. A kind can no longer be named `constructor`.

The games layer is at 1.2.0. An agent that can only write text files can give a game its own pictures, drawn from SVG or canvas code (`sprites@1.0.0`), and its own effects and a short tune (`sound@1.0.0`). `loop@1.0.1` stops when it is told to, inside a step too, and `pointer@1.1.0` gives every callback the speed of the finger, so a swipe after a slow aim counts. Apps on the earlier versions stay on them.

`run_preview` also opens the page at 320, 700 and 1280 pixels after the play and says at which it scrolls sideways, and it gives the app's brief beside the pictures. What `write_app_files` and `git_sync` say of the files they stored now covers scripts and styles written inside a page, import maps, addresses under `/_handroll/` that nothing answers, and TypeScript that a page loads, with fewer false alarms. The guide has more on how an app should look and on keeping a half-done form. Its part on Expo is gone, since that support is at an alpha stage; apps built with it work as before.

A record made or changed offline shows the time it was made on the device until the server has it, not 1970, and an edited one moves to the top of its list at once. A script that has used up the account's notifications or AI requests for the day gets the code `conflict`, as at the app's own limit, where it got `quota`. A lock on the screen that an app lets go while the browser is still granting it is let go. In `base.css` a tick box keeps its size beside a long text, and a picture with `width` and `height` in the markup is fitted into its box, not stretched.

Opening, listing, editing and deleting read far fewer rows of the database: an edit or a delete no longer reads the search rows of every other record.

Where `BILLING` is `on`, the checkout takes cards, with Apple Pay and Google Pay, and Link, and nothing else that the Stripe account has on. Settings says when a plan renews, and that a cancelled one ends. Leave `BILLING` empty, the default, and none of this is there.

If you deployed before this: the migration `0017_plan_dates.sql` only adds columns, and there is no new var or secret. Each installed app shows its update notice once. A request that waits and holds a pattern of the kinds refused above is turned down when it is approved: have the agent ask again. The version before works on the new database, but it does not serve `sound@1.0.0`, `sprites@1.0.0`, `loop@1.0.1` or `pointer@1.1.0`, so an app that loads them does not start for someone who has not opened it, and it runs patterns on the old engine, a slow one made meanwhile too.

## Handroll on a computer, and a copy that is ready sooner

In a window of 720 pixels or wider, Handroll's own screens are laid out for a computer. The tabs are in the header, and nothing floats over the page. From 960 pixels Home has the apps on the left, and what waits for you and the ask box on the right; an app's page has asking on the left, and its other screens and Remove on the right. Explore stands in columns. Every screen with one column, such as Settings or an approval, stands in the middle. With larger text set in the browser, both layouts start in a wider window. A phone looks as it did.

With a mouse, an app opens in a tab of its own and Handroll stays open; by touch it opens in place. "Copy prompt" is beside the button that asks your agent, for a chat already open in another window. Command or Control with Enter asks. At every width, a click outside a dialog closes it, as Escape does, in a browser that knows `closedby`.

Approving a copy of an app or of an example, or an app made from a starter, no longer waits for the app's first commit in git. For a few seconds the answer and `get_app` have `git.head` and `git.error` both null, which means that the commit is still being made. `git_token`, `git_sync` and the first write to the app wait for it, so a write sent at once can take a few seconds longer. The commit is noted when the app is made, so the cron tick makes it if nothing else has. Two calls that make one repo at the same moment no longer fail with "already exists", and the repo of an app removed while it was being made is deleted.

If you deployed before this: there is no migration, and no new var or secret.

## Agents have a read limit, and can copy an example by its name

An agent that reads far more than agents usually do is paused until its owner lets it go on: past 5,000 reads in an hour or 10,000 in a day, or 20,000 in a day for all of an owner's agents. A read is one record, or 2,000 characters of an answer where that is more, and an app counts for no more than it holds, so a routine may read its whole app every hour. The owner gets one notification, sees the pause on Home, and lets the agent go on, with a passkey, or disconnects it in Settings. Until then each of the agent's calls answers 403 `paused`, and its previews and git tokens end. The figures are the `agent_reads_` lines of `LIMITS` in `src/contract.ts`. The privacy note says that how much each agent reads is kept for 30 days.

`duplicate_app` takes the name of an example where it takes an app's slug: "Add Check It from Handroll's examples" is one call and one approval, and the agent no longer reads the files and writes them out again. The copy is a draft with the example's files, kinds, grants, brief and shortcuts, and no records. The agent publishes it, and if it starts, its first version goes live without asking again. A published app of the owner's with that slug is copied instead of the example. The approval is refused if the example's kinds, grants or layers changed while the request waited. An app that keeps no records now says "It saves nothing in Handroll." on its page and on the approval page.

Phaser loads in an app without the camera and microphone grants. In Chromium it stopped as it loaded, because it writes to an old name for the camera that Handroll had made read-only. The write is now ignored, and what an app without a grant is refused stays the same.

Handroll's tab, in demos and in Review mode, rests at 30% of the window's height and stays at that height open and closed. A place someone dragged it to is kept.

`/llms.txt` tells an agent that is not connected yet what Handroll is, how its person joins, how to connect it, with the steps of the "Connect an agent" card, and what to do once connected. `/llm.txt` and `/AGENTS.md` lead to it, and the front page links it. Only a Handroll with `POLICIES` set has it: on any other, these three addresses are now a 404.

The privacy note says that a draft can also run in a browser at Cloudflare when an agent publishes it, not only when it tries it. The date of the note stays.

Where `BILLING` is `on`, someone back from paying has their plan at once, also when Stripe's event is late, and only one checkout page is open for an account at a time, so nobody pays twice. A payment that was not needed is cancelled and marked in Stripe with `refund: owed`, and Settings tells the person. Leave `BILLING` empty, the default, and none of this is there.

If you deployed before this: the migrations `0015_one_checkout.sql` and `0016_agent_pause.sql` only add columns, and there is no new var or secret. Each installed app shows its update notice once. To go back to the version before, decline any request to copy an example first: that version cannot show or approve it. It also ignores a pause.

## An app that does not start is not published, and reporting a shared app

When an agent publishes a draft, Handroll first opens it in the browser that `run_preview` uses. A draft that does not start is refused, and the agent reads what broke, in which file and on which line. It did not start when it has no `index.html`, when `script.js` cannot be read, when a script of the page did not load, or when the page met a `SyntaxError`, `ReferenceError` or `TypeError` as it opened. If the owner wants it live as it is, the agent calls `publish_app` with `anyway: true`. The request then always waits for the owner, for a first version and with approvals switched off too; the page says that the version did not start, and its button reads "Publish anyway".

A publish takes several seconds longer and uses one of the account's 100 browser runs a day. When the check cannot run, because there is no `BROWSER` binding, the runs are spent or the page is slow, the publish goes on and `check` in its answer says so. Going back to an earlier version is not checked, and neither is anything the owner does. `write_app_files` now looks at `script.js` for errors in its syntax alone, since no page loads that file, and `run_preview` also draws WebGL for a page that asks for it only after it has loaded.

Someone in an app another person shared can report it. "Report this app" on its card prepares an email to the address in `ABUSE_EMAIL`, a new var, and names the app in it. The owner is not told. Leave the var empty, or out, and there is no such button.

The notice of an offline change that was dropped is no longer lost when the page closes at that moment: it is kept until an open page has told the person, and given to three pages at most. So `write-failed` can fire more than once for one write, and its handler must not reload the page or save the write again. When someone else has signed in on that browser since, the notice comes without the content of the change, unless it is known to be theirs.

An app whose agents are switched off no longer shows a routine as needing attention, and a tip hidden for that reason no longer holds back the next one. An app opened offline just after a sign-in knows who is signed in. On a poor connection the super app no longer reloads when a tip cannot be fetched, and no longer stacks up its 15-second checks. A second export within a few minutes gets a page that says when to try again and leads back to Settings.

The steps for ChatGPT say that it works on Plus. The document that tells an agent where to sign in, `/.well-known/oauth-protected-resource/mcp`, is now also at `/.well-known/oauth-protected-resource`, where some agents look for it.

Muse can be connected, by steps that a person followed to the end. It does not register itself: it asks for a Client ID, which the card shows from `MUSE_CLIENT_ID`, a new var. `docs/connect-your-agent.md` has the one command that makes an ID for your Handroll. Until the var is set, the Muse tile says that it cannot be connected yet.

If you deployed before this: there is no migration and no new secret. `ABUSE_EMAIL` and `MUSE_CLIENT_ID` are new vars, and both may stay empty. Each installed app shows its update notice once. If you go back to the version before while a "Publish anyway" request waits, its page no longer says that the version did not start: decline such requests first. A page of the super app left open shows gaps in Activity until it is reloaded.

## Ask your agent for the app you tried in a demo

The tab on a demo asks the visitor's own agent to make the app theirs. A tile for each agent leads to connecting it: Claude's opens Claude, and on your own Handroll the others open Settings. The page that connects an agent offers a box, already ticked, to add a fresh copy of the example, and Allow adds it once. Nothing typed in a demo comes along. A cookie that holds the example's name and an id for the new app remembers for an hour what was asked for.

While sign-up is open, someone with no account can make one on the page that connects an agent, by the rules of the join screen: username, passkey, robot check, daily cap and recovery code. "Make an account without one" on the demo's tab leads to the join screen and then to the app in Explore. While sign-up is closed and `POLICIES` is on, the tab says that joining takes an invite and links to `/#waitlist` on your front page. A security key now works in a browser that has no passkeys of its own.

There is no migration, and no new var or secret.

## Share an app, Review mode, tips, and a demo with no account

An owner can let up to 5 people use one of their apps, on the same records. "Use it together" on the app's page makes a link for one person, which works once and for 7 days, and shows who is in, with a way to remove them. Joining always takes a passkey, and a link can make an account while sign-up is closed: 5 for each owner, ever. Everyone in the app sees all its records and who made or last changed each. The owner chooses, with the first link, whether their agents may use the app's records. An open shared app shows another person's change within about 15 seconds. In code, `me()` of the data client answers `me` and `people`, a record has `created_by` and `updated_by`, and `change` fires with `why: 'shared'`; `read_guide` has the part `shared`. The terms and the privacy note of the hosted service say what each person sees of the other: if you turned `POLICIES` on with pages of your own, change yours too.

Review mode is a checkbox on an app's page, off until its owner turns it on. The app then shows a small tab, which opens a sheet for feedback with a picture of the screen, the last minute's steps and the errors. Each part can be left out, what a field holds is covered in the picture, and nothing is sent before Send. An agent reads a report with `list_user_requests`, where `request` gives one whole, with its picture and steps `run_preview` can play again. The picture, steps and errors go after 30 days.

Someone in their first four weeks sees up to 6 tips on Apps, one at a time and about three days apart, each chosen from what they have and have not done. "Not now" puts one away, two ignored end them, and Settings has a switch. Tips come as notifications, one a week at most, only to someone who asked for that. Handroll also asks once on each device whether to turn notifications on.

When a routine has a schedule and its agent has not come for it in over a day, the app shows it needs attention and the owner gets one notification, unless they switched agents off for that app. Its page can ask the agent to set it up again, give the routine to another agent, or stop expecting it. An agent should begin every scheduled run with `get_app`.

`/try/checkit` opens the Check It example with no account. It runs in a sandboxed frame on an address of its own, may connect nowhere, and keeps what is added in the visitor's browser. An example has a demo when it has a `sample.json`. The username `public` is now reserved. Explore has a new example: Ever After, a pop-up bedtime story each night, which an agent writes.

"Connect an agent" is now a tile for each agent: Claude, ChatGPT, Grok, Grok Bot, Muse, Gemini, Claude Code, Codex and others. Picking one shows only its steps, with a button that opens it, what to copy, and the plan or computer it needs. The card says when the agent has connected, with no reload. In Settings, "Revoke" beside an agent is now "Disconnect". The steps follow each maker's documentation, except Muse's, and the card says which have not been tried. The logos belong to their companies, so this template leaves them out and the tiles show names.

`run_preview` takes `computer: true` to open a draft at 1280 by 800 with a mouse and say when the page scrolls sideways, and steps that cut the network and bring it back, so an agent can check that an app opens and saves with no signal. The guide asks for a layout that works on a phone and on a computer.

Handroll knows which of its shared libraries, in which version, each app's pages and scripts name. `get_app` lists them with the newest version served, and the Admin page counts how many live apps use each version, never which. It reads the files stored so far on its first five-minute runs after the update, 50 at a time.

When a version of a shared library is listed in `client/lib/retiring.json` with a safety problem, the owner of each app that names it is told in plain words, on the app's page and by at most two notifications, and `get_app` tells their agent which version to move to. An admin sees the addresses of those apps, and whether a notification went out. The list ships empty.

Edits made offline build on each other. Two edits of one record made with no signal can no longer replace what another device saved: when the first is refused, those made from it are refused with it, and `write-failed` says so. `handroll.records.get` now includes edits that still wait, as `list` and `search` do. A change is sent only as the person known to have made it: while someone else is signed in on that browser it waits, unseen, and goes out when its maker is back. A change more than 7 days old is dropped and reported by `write-failed`, as before, but without its content when it could be another person's.

A window in view beside the one in use keeps up. Home, an app's page and open apps ask for changes every 15 seconds, for up to 10 minutes after the window was last used, and so show what an agent did without a click. An app hears of it by `change` with `why: 'visible'`, and only when something other than itself changed.

Also in this release: `/add-to-home` shows how to put any web app on a phone or computer, and an app's `/install` page uses the same steps, from the [add-to-home](https://github.com/gethandroll/add-to-home) package. The consent page says that an account has no room for another agent before you press Allow. Changing one "Ask me before" switch no longer undoes a change made on another device. `CLAUDE_LISTING` is a new var for a Handroll that is in Claude's connector directory: leave it empty, and Claude opens on its box for adding a custom connector.

Paid plans, still off unless `BILLING` is `on`, are now called Free, Hobby and Pro, and limit how many people an app can be shared with instead of how many apps use AI. The keys in `STRIPE_PRICES` are `hobby:month`, `hobby:year`, `pro:month` and `pro:year`, and billing needs the new var `STRIPE_PORTAL`. With billing off, nothing is for sale and an app can have 5 people besides its owner.

If you deployed before this: the migrations `0005_routine_behind.sql`, `0006_tips.sql`, `0009_sharing.sql`, `0011_blob_libraries.sql` and `0013_events_safety.sql` only add tables, columns, indexes and triggers. `0005` also starts the count of every routine at the release, so no notice comes on the first day. `0012_plan_names.sql` renames the plans of accounts that have one, and changes nothing where billing was never on. Each installed app shows its update notice once.

The version before has no shared apps. To go back to it once anyone has joined one, run these five statements in this order while this version still runs, then roll back, then run all five again straight after: `UPDATE members SET ended = unixepoch() * 1000 WHERE ended IS NULL`, `UPDATE invites SET revoked = unixepoch() * 1000 WHERE kind = 'share' AND used IS NULL AND revoked IS NULL`, `UPDATE app_tokens SET revoked = unixepoch() * 1000 WHERE member IS NOT NULL AND revoked IS NULL`, `DELETE FROM grant_codes WHERE member IS NOT NULL`, and `DELETE FROM push_subscriptions WHERE member IS NOT NULL`. They end every share: when this version is back, each person needs a new link from the owner. Until then the version before cannot delete a shared app forever, or close an account whose app has had members. Try neither: both fail, after the app's git copy is already deleted.

## The terms and the privacy note describe a service that is not a beta

`/terms` and `/privacy` no longer call Handroll a beta. They say what can be restored and undone today, that files are not backed up, and that you should keep a copy of what matters. The 30 days' notice and the export that were promised for the end of the beta are now promised before Handroll closes. Pre-orders are no longer sold, and neither page mentions them. `TERMS_VERSION` is `2026-12-23`. Both pages still describe the hosted Handroll: write your own before you turn `POLICIES` on.

## The privacy note says who can read a notification in the iOS app

`/privacy` said the push service cannot read any notification. That holds in a browser, where the content is encrypted. In the iOS app Apple can read the title and text, and the note now says so. The note, `/terms` and `TERMS_VERSION` carry the date `2026-12-22`; the terms' own words are unchanged.

## Notifications follow the sign-in, and one account has more limits

Notifications on a browser now belong to the sign-in that turned them on. Signing out, "Sign out everywhere", removing a passkey or signing a device out of an app ends them there, and they come back when you sign in again on that browser. Nobody who is signed in has to turn them on again.

What is handed out for a short time ends with what it was handed out under: a code that opens an app with the passkey that asked for it, a preview with the connection of the agent that made it, a git token with its agent or its owner's sign-ins. A suspended account's copy links are not found until the account is let back. A scheduled script runs with the grants it has when it starts.

One account has limits on more of what it adds, all far above ordinary use and listed in `LIMITS` in `src/contract.ts`: 100 requests waiting for approval, 5 MB together; 50 kinds in an app, 200 kB together; and per day 50 notes, 50 more from agents, 200 asks and 100 copy links. Changes to apps, requests for approval and the file list of each new version now count in the 100 MB of history an account may write in a day. A refusal says which limit it met and what to do. Decided requests are kept for 90 days. An owner past the day's limit can still decline requests, undo changes and remove apps, and a request approved then keeps waiting for the next day.

App icons are served with one policy everywhere, and new ones are checked more strictly.

An install link opened on a device with no passkey now shows the normal sign-in page, with how to add a passkey there, and goes on to the app once you are signed in. A copy link you already used opens the app it made for you, instead of saying it no longer works.

If you deployed before this: the migration `0010_push_signin.sql` only adds a column. A browser that has notifications on keeps them, and is tied to its sign-in the next time it opens Handroll or the app.

## A script's AI decides and writes no text, and `ctx.ai.run` is gone

A script with the `ai` grant now asks with `ctx.ai.decide({ state, questions })`: up to 64 questions in one request, each a yes or no, a choice from a list or a score, and each answered with its probabilities. It writes no text: no summary, story or value pulled out of a sentence. That is a routine's work, where the owner's own agent writes on a schedule. The approval page says "It can use AI to sort and decide". Handroll picks the model, now `@cf/cloudflare/clef-flash` on your Workers AI account. A grant already approved stays, and so do the limits: 50 requests a day for an app and 100 for an account.

An agent can test a scheduled script as it will really run. `dry_run_script` takes `at` (the time the script sees), `answers` (what another service would reply) and `runs` (up to 168 runs of `scheduled` at its next due times, 7 when the script has `ai`), and lists each write the script would have sent to another service, without sending it. Its `GET` and AI requests are real. `run_preview` takes `at` and `timezone`, so a draft can be played at a chosen date and time in a chosen zone.

Phaser 4.3.0 is served beside 4.2.1, and the guide points new apps at it. An app on 4.2.1 keeps the same files.

Work is no longer lost without a word. Several `write_app_files` edits of one file sent at once all land, or are refused with the reason. A change made offline that waits more than 7 days is reported to the app as `write-failed` with the code `expired`. A slow commit can no longer put old files at the head of an app's git repository. An agent or a script can now save 100 records with ids in one call, and a script run that wrote that many can be undone; before, 99 or more failed.

An app counts as opened only when one of its pages was on screen, not when the browser fetched its service worker. Changing `REVIEW_CODE` or `REVIEW_OWNER` ends the sessions and agents the code opened from this release on. A script with no `on_record` no longer costs a database read for every new event. Deleting history no longer reads all of it, so removing an account or an app is quick. A served library's files are now committed in `client/lib/` and copied by the build, byte for byte what they were. The scheduled handler waits for every job and logs each that fails, so one failure no longer cuts off the rest.

Making an invite or a recovery link now asks the admin for their passkey each time: a signed-in session alone is no longer enough. Disconnecting an agent in Settings now also ends the git tokens it holds; if the git service does not answer, the agent is disconnected all the same and those tokens run out by themselves within the hour. Deleting an item forever now also clears its content from the answers kept for a repeated request; for items deleted forever before this release, those answers still go within 90 days. An app whose live pages met errors three times or more in the last 7 days shows "Needs attention" to its owner, with a button to ask their agent for a fix. When the super app cannot load, it says so and offers Try again instead of showing the sign-in page, and deleted items past the first 50 can be reached.

The tables and routes for reports sent from inside an app are here. Review mode turns them on.

`server.json` describes Handroll's MCP server for the [MCP Registry](https://registry.modelcontextprotocol.io): the hosted service's, and one on a domain you deploy to. The README links the hosted service, invite-only for now with a waitlist, and says that the admin can open sign-up to anyone, with a daily cap.

Paid plans exist behind the new var `BILLING`, made for the hosted service. Leave it empty, the default: every account has the same limits as before and nothing is for sale. Turning it on holds every account to a plan and needs Stripe: the var `STRIPE_PRICES` and the secrets `STRIPE_KEY` and `STRIPE_WEBHOOK_SECRET`.

If you deployed before this: change every script that calls `ctx.ai.run` to `ctx.ai.decide`, or its AI calls are refused with `bad_request`; there is no compatibility layer. The migrations `0002_plans.sql`, `0003_opened.sql`, `0004_event_links.sql`, `0007_reports.sql` and `0008_report_evidence_created.sql` only add tables, columns, indexes and triggers, and fill the new `apps.active` and `app_tokens.opened`. Each installed app shows its update notice once.

## Fewer update prompts, and saving files says what will break

An installed app no longer shows "update ready" after a platform release that changed nothing it runs. Its service worker stops bundling shared code whose minified names shifted on unrelated edits, and it reads the served-library list from `/_handroll/libraries.json` instead of carrying all of it, so adding a library leaves every other app's worker as it was.

`write_app_files` and `git_sync` now answer with findings for the files written: `breaks` (syntax errors, paths the draft does not hold, bare or other-host imports, a `fetch` to another host, inline handlers and styles the app's policy refuses), `notes` and what was cut. Paths the host itself serves, such as `/_handroll/client.js` and `/install`, are never reported missing. The guide tells an agent whose sandbox can install packages to type-check and compile there.

## One migration for the whole schema

`migrations/` is now one file, `0001_init.sql`, which makes every table, index, trigger and search index in the order they depend on each other. A new deploy applies it alone instead of replaying 25 migrations. The schema it builds is the one a Handroll deployed before this holds, object for object.

If you deployed before this: there is nothing to do. Your database already has a migration named `0001_init.sql`, so the deploy applies nothing. You may delete the rows of the old migrations: `pnpm exec wrangler d1 execute DB --env="" --remote --command "DELETE FROM d1_migrations WHERE name != '0001_init.sql'"`.

## Layers for games, a first-week question, notifications in the iOS app

An app can now be built on a layer: a set of modules, a guide, a starter and checks for one kind of app, pinned to its version. The first is `games@1.0.0`, with three new modules every app can import from `/_handroll/lib/`: `loop@1.0.0` (a fixed-step game loop that pauses when the page is hidden), `pointer@1.0.0` (touch, mouse and keys) and `view3d@1.0.0` (a 3D view fitted to the screen). A fourth, `wasm@1.0.0`, loads WebAssembly. `create_app` takes `layers`, and an app made on `games` starts from its starter; `get_app` and `get_example` answer `layers`; `run_preview` runs the pinned layers' checks after its steps; `read_guide` takes `layer` in place of the `games` section, which is gone. Duplicates, copies, installs and exports keep an app's layers. Daily Links and Marble are pinned to `games@1.0.0`, and Explore has a new example on it: Sinkhole, a marble on a tilting 3D table.

The super app now asks an owner, once, on days 2 to 7 after joining, what they would have used instead and whether they would pay to keep Handroll. An answer or a dismissal is counted, never shown, and so is a notification that reached none of the owner's devices. The privacy page says so.

The iOS app can get notifications through Apple's push service. Set the secrets `APNS_KEY` (the `.p8` key's text), `APNS_KEY_ID` and `APNS_TEAM_ID` to send them; a device is reached only while the sign-in that registered it lives. The Notifications switch in Settings shows only in an iOS build that has them.

Also in this release: the landing page's link preview shows the Check It example, drawn from the page's own headline; the super app loads 1.2 kB less JavaScript; and the bench measures module use and compares runs.

If you deployed before this: there is nothing to do. The migrations `0025_week_one.sql`, `0026_app_layers.sql` and `0026_native_push.sql` only add two columns and a table. An agent that asked `read_guide` for the `games` section now asks for the `games` layer. With the three APNs secrets missing, nothing is sent to iOS devices.

## A preview has its own records

A draft's preview used to read and write the records its owner keeps, so an agent trying add, edit and delete in a preview changed real data. Each app now has a scratch: its own set of records, which the preview host, a script's dry run and the record tools called with `preview: true` read and write in place of the app's. Nothing done there changes what the owner keeps, and a scratch write wakes no script.

A scratch starts as a copy of the app's newest 2,000 records up to 5 MB, or empty: `preview_app` and `dry_run_script` take `records: 'copy'` or `'empty'` to start it again. `put_app_records` with `preview: true` puts sample records in it. It takes 10 MB of writes, and goes when the app is published or after 7 unused days. The guide now tells an agent to try every flow that writes in the preview, on a copy and on an empty scratch.

A dry run now writes for real, to the scratch: a later read in the same run sees an earlier write. It still sends no notification and no request but a `GET`.

Also in this release: a `run_preview` tool that runs a draft in a browser of the platform's, through the new `BROWSER` binding (Cloudflare Browser Run, billed by the browser hour on Workers Paid; remove the binding and the tool answers that there is none); an app's brief, what it is for as the owner and their agent agreed it, which an agent sends with `create_app` or `publish_app`, `get_app` returns first, and the owner reads on the app's page, its History and its export (`apps.brief`); and libraries built for every app to import, in `web/public/_handroll`.

If you deployed before this: there is nothing to do. The migrations `0023_scratch.sql` and `0024_app_brief.sql` only add tables and a column.

## Apps ask before using the camera, the microphone or the location

An app now needs a grant before its pages may ask for the camera, the microphone or the location. An agent asks for `camera`, `microphone` or `location` in `create_app` or `change_app_grants`, the approval page names each one, and the owner can take it away at any time. Without the grant the browser refuses the request, or the platform's own script does where the browser does not (Safari and Firefox). The browser still asks the person the first time.

A fifth "Ask me before" switch covers these three and anything that adds to what an app's script may do. It is on for every account. A copy link and the screen that adds a copy say which of the three the app can ask for.

There are limits. An app written on purpose to get round the grant still can, for example from a window it opens, and the browser's own question is then the protection. Taking a grant away does not take back the browser's permission: clear that in the browser's settings. `docs/architecture.md` says more.

An app's own service worker is no longer served: the platform's is the only one on an app's host, and an old one removes itself.

If you deployed before this: an app that uses the camera, the microphone or the location stops being able to until you give it the grant. Ask your agent to request it. There is no migration.

## Daily Links, and examples that use a library

Explore has a new example: Daily Links, a daily round of miniature golf in three dimensions.

An example can now use a library that is not text. Its `vendor.json` names the package, and `pnpm build:examples`, which `pnpm build` runs, makes the file with its licences. The files are served as static files, never held in the Worker, and each one's size and hash are checked when the example is added. `get_example` lists them under `vendor` with the package and version each came from.

If you deployed before this: there is nothing to do.

## Switches save one at a time, and chat agents leave git alone

Changing two "Ask me before" switches quickly no longer loses the second change: the others wait while one is being saved.

The server's instructions and the guide now say that git needs a shell on a machine that reaches Handroll. An agent in a chat app uses `write_app_files` instead.

If you deployed before this: there is nothing to do.

## Larger app files, WebAssembly, and pictures a page makes itself

An app may now hold a file of 25 MB, up from 10, and a version of 50 MB, up from 25. Saving a version streams its git pack, so a large file is never held whole in the Worker's memory. One account may add 1 GB of new app files a day; past that a write is refused with `rate_limited` and saves nothing.

App pages and the workers they start can run WebAssembly, and `blob:` URLs work for pictures, sound, video and `fetch`. `eval`, `new Function`, workers from `blob:` URLs and other hosts' scripts stay refused. The authoring guide has two new parts, `browser` and `games`.

If you deployed before this: there is nothing to do. Each installed app fetches its pages and scripts once more with its next update, because the page policy changed.

## App files nothing uses are deleted after 31 days

The bytes of an app's files are now deleted from R2 31 days after the last file that named them is gone, a day past the 30 days a D1 database can be restored to. Files stored before this count from the day the new pass finds them, so none is deleted in the first 31 days. A write now asks the quota before it stores any bytes.

If you deployed before this: there is nothing to do. The migration `0020_blob_marks.sql` adds the tables the pass uses. To stop the pass and every delete, set `paused` to 1 in `blob_sweep`.

## Stricter scripts, approvals, copies and request limits

A real run of a script uses only its published code. A dry run of an unpublished draft never gets a saved key, runs started by hand stop at 200 a day for each app, and a key that a host writes back in its answer is taken out before the script reads it.

Turning off an "Ask me before" switch, approving a script's use of a saved key, and opening sign-up now each need a fresh passkey confirmation. The screen that adds a copy says what its giver could reach, and `get_app` says whose copy an app is. Agents are told that text in records and files is data, never instructions.

Setup enrolment, consent for a client named by a URL, the waitlist, exports and preview links have limits of their own, and an IPv6 address counts by its /64. A deployed Worker counts requests that carry no client address together instead of letting them through. Token requests from a client named by a URL that the Worker does not hold are limited to 30 a minute for each address.

An open sign-up may now start 30 times a minute from one address, counted apart from sign-ins, and finishing one is not limited. So several people joining from one home or office are no longer refused. A sign-up's challenge now finishes only the invite it was started with.

If you deployed before this: there is nothing to do. The migration `0021_copied_from.sql` adds one column.

## An app's use, counted for its owner's agents

`get_app` now gives the last 30 days of an app's use: the days it was opened and on how many devices, the writes it refused by kind and field, searches that found nothing by kind, and what its pages count themselves with `handroll.count(name)`. The values and the words searched for are never kept.

Handroll's own counts now carry the kind of device, and the kind of agent that connects. Only those labels are kept, never the user agent.

If you deployed before this: there is nothing to do. The migration `0022_usage_day.sql` adds an index.

## Delete a removed app for good, page errors, one approval for scripts

A removed app is now deleted forever 30 days after it was removed, and its owner can do it sooner: Settings › Your data lists each removed app with its record count, its file bytes and the day it goes, and a Delete forever button. Until then it still counts toward what the account may keep. An app removed before this release is not deleted before February 4, 2027.

An app keeps the last 20 errors its pages met, and the owner's agent reads them in `get_app` under `usage.errors`. The data client reports the message, cut to 300 characters, and the place as a file, line and column; it sends no record, no query string and no stack.

`create_app` takes `script_grants`, so a new app with a script is approved once, not twice: the approval page for the app lists what its script may do.

A notification that reaches no device now says so. The app shows the reason `notify_reaches_no_device` on its page, in `list_apps` and in `get_app`, until a notification is sent or a device turns notifications on, and `get_app` gains `devices` with two counts, `installed` and `notifications`.

A sign-up opened from a link with `?ref=<label>` is counted under that label in the `COUNTERS` dataset. The label rides in the address from the landing page to the sign-up and is not stored in the browser or on the account.

An app's token that names another app of the same owner now gets `404 not_found`, the same answer as for an app that does not exist. An AI answer's cap is 320 tokens, down from 400, so a JSON answer that runs to the cap finishes inside the 20 seconds a request is given.

The guide an agent reads when it builds an app is cut by about half, each part held to a byte budget that a test enforces. No tool, route or rule of the platform changed with it.

The template now carries five more documents: `docs/architecture.md` (what Handroll is and how it works, from the data to the security model), `docs/data-architecture.md` (records, the write path and every table), `docs/app-flow.md` (from an ask to an installed app, step by step), `docs/connect-your-agent.md` (connecting each agent, client by client) and `docs/super-app.md` (the super app's screens, offline behaviour and the phone apps). They name your domain as `example.com`. The README, contributing guide and security policy are shorter.

The template now typechecks without a `COUNTERS` binding: `env.template.d.ts` declares it as optional, so a Handroll that counts nothing builds as before. Underneath: wrangler 4.171.0, agents 0.35.0, and patch updates to effect, preact, isomorphic-git and @cfworker/json-schema.

If you deployed before this: your next deploy applies two migrations, `0016_app_errors.sql` (a new table) and `0019_notify_reach.sql` (one index). There is nothing else to do.

## Explore replaces the gallery, product counters, and traces with Issues

Explore replaces the gallery. Its catalogue holds 28 ideas on four shelves, each naming the kind of paid or ad-filled app it replaces, and eight of them are example apps anyone can add as they are: Morsel, Scout, Pawnroll, Husky Hop, Nines, Bars, Check It and Fusebox. A new account's first screen lists the eight. Inside the Android app, "Add it as it is" ends on a link that opens the install page in the default browser.

Inside the iOS app, Install on an app's page opens the app's `/install` in Safari, which can add it to the home screen, and the steps include tapping View More in the share sheet.

An installed app can ask its own host for a live answer with `fetch(path, { cache: 'no-store' })`; its service worker no longer answers that request from its cache.

The Worker counts sign-ups, apps built, published and installed, and return visits in Workers Analytics Engine, through the new binding `COUNTERS`. Each data point holds the event, the app's id and the owner's id, and nothing about a person's device or where they are. The privacy note and terms say so, and `TERMS_VERSION` is now `2026-12-13`.

Workers Observability now logs and traces every request and turns on Workers Issues.

If you deployed before this: there is nothing to do. Without a `COUNTERS` binding nothing is counted; to count, add an `analytics_engine_datasets` entry named `COUNTERS` to your `wrangler.jsonc`, and the dataset is made by its first write. The template's `wrangler.jsonc` now turns Issues on.

## A README that says what is true now

The README opens with Handroll's headline, "Software made just for you", and lists iPhone with Android and desktop browsers for home-screen install, offline use and notifications; the share target is Android's. The "iPhone: not supported" entry is gone.

If you deployed before this: there is nothing to do.

## History kept 90 days, and app hosts that tell strangers nothing

Undo, the activity feed and a script run's logs now reach back 90 days (`LIMITS.history_days`), and a cron prunes what is older; a deleted record not undone stays, so the trash can still restore it. What record writes add to the change history is capped at 100 MB an account a UTC day (`LIMITS.user_history_bytes_per_day`); past it, writes wait for midnight UTC with 429 `rate_limited`, but the owner's own undo is never refused. The migration `0015_history.sql` adds the indexes the pruning reads.

An app host now decides who is asking before it reads what exists. A request with no app cookie, or one that stands for no one, gets the same answer whether or not an app is there, and the pages it can reach name no app. `/grant` takes the address's slug and username instead of the app's id, and answers one 404 for an app that does not exist and for another person's.

A new app's first version goes live with the approval that created it, without a second approval to publish; every later version still waits when the publish gate is on. A trial run of a script reaches only the hosts and AI the owner approved, and only the agent that holds a routine may reword it, with the owner shown the old and new text.

A new account opens on the example apps before it asks to connect an agent, Apps offers notifications once there is an app, and the install page shows a QR code that takes it to the phone. The guide an agent reads is now one file per part in `client/guide/`, starting with `core.md`.

An optional secret, `OPENAI_APPS_CHALLENGE`, answers OpenAI's domain check at `/.well-known/openai-apps-challenge`; while it is unset that address is a 404.

If you deployed before this: there is nothing to set. The migrations run with the deploy.

## No install steps inside the iOS app

Inside the iOS app an app opens in a view with no browser toolbar, so the steps to add it to the home screen could not be followed there. An app's page in the super app now shows only Open inside the iOS app, and an app's `/install` sends a request whose user agent names `HandrollApp` to the app's start page instead. In a browser nothing changes.

If you deployed before this: there is nothing to do.

## Fewer database calls for each request

An app host now reads the app, the visitor's sign-in and what the app may reach in one database call, and a record write reads nothing before its one batch: a write or a read on an app host costs two calls instead of five to seven, and an agent's `put_app_records` and `list_apps` four. The record quotas read a running total for each account, kept by the database itself, instead of counting every record on each write.

If you deployed before this: there is nothing to do. The migration `0014_record_totals.sql` adds the totals and fills them from the records already there.

## Files on records, Android shortcuts and badges, a deeper health check

A kind can name file fields (`file_fields`, at most 8), whose values are ids of files an app keeps with `handroll.files.put` and reads with `handroll.files.get`. One file is at most 10 MB, a record names at most 20, and an account keeps at most 500 MB of them. A record's purge and an account's removal delete its files, and the account's export carries them. The migration `0011_record_files.sql` adds the tables and the column.

An app has one sentence on what it does, at most 160 characters, written by the agent that made it and shown on its page and on the approval page. An app's page puts its records, script and routines on an Inside screen, and its versions and recent changes on a History screen. The migration `0010_about.sql` adds the column.

On Android, an app can name up to four long-press shortcuts with its identity, a notification can set the icon's badge, a page can hold a wake lock, and files shared to an installed app reach it. The data client says how many writes wait to be sent. The migration `0012_app_shortcuts.sql` adds the column.

The MCP tool list is held to a budget: what it lists is shorter, gated tools declare only the approval they start, and `list_apps`, `get_app` and `read_guide` are marked to stay loaded. The sign-in screen words passkeys more plainly and offers a second one; with the var `PASSKEY_SIGNAL` set to `"on"`, it tells a device to forget a passkey this Handroll does not know (off by default; leave it off when another deployment shares your passkey domain). The setup page follows each client's own documentation, there is a new example app, and a copy of an app starts with no git history.

`/healthz/deep` checks D1, KV and R2 and answers 503 when one fails, and the smoke check that ends every deploy now asks it.

If you deployed before this: there is nothing to set. The three migrations run with the deploy.

## Sign-up without an invite, behind a switch

The admin screen can now open Handroll to people without an invite, with a cap on how many may join in one UTC day, and close it again at once; no deploy is needed. A sign-up without an invite passes a Cloudflare Turnstile check before a passkey is made, and the admin's people list says how each person joined. While the door is closed, or the day is full, the join screen offers the waitlist.

Opening needs the widget's site key in the var `TURNSTILE_SITE_KEY` and its secret in the secret `TURNSTILE_SECRET`. The migration `0013_signup.sql` starts every Handroll closed.

If you deployed before this: there is nothing to do. With either Turnstile value missing, sign-up stays invite-only, as it was.

## Every statement says whose data it is for

The Worker now prepares its SQL through handles in `src/core/db.ts`: one person's tables, the directory's (accounts, sign-ins, invites and links, read before the owner is known), or a named crossing between people. A handle reads the tables out of each statement and checks their class. The new var `STORE_CHECK` set to `"throw"` refuses a statement of the wrong class; empty, the default, logs it and runs it.

If you deployed before this: there is nothing to do. With `STORE_CHECK` missing or empty nothing is refused.

## Every stored script schedule is now a cron expression

A script's schedule saved before cron schedules, as `"hourly"` or `{daily, tz}`, is rewritten in storage to `{cron, tz}`: `"hourly"` becomes `0 * * * *` in UTC, and `{daily: 7, tz}` becomes `0 7 * * *` in the same time zone. Each runs at the same times as before, and its next run does not move. The rewrite covers scripts' grants and the requests to change them, decided or waiting. The code that read the two older forms is gone.

If you deployed before this: there is nothing to set. The migration `0009_cron.sql` runs with the deploy. Deploy the previous release first if you skipped it, so nothing writes an older form after the migration has run.

## Routines, a note for your agents, and shorter Settings and app pages

An agent can now declare the work it keeps doing for an app, as a routine: a name, one sentence on what it does, a cadence (a cron expression and a time zone, or none for work done when asked), the kinds it reads and writes, what it needs from outside, and the instructions whoever does it follows. Handroll stores a routine and who does it, and never runs one. An agent passes `routines` to `create_app`, changes the whole set with `change_app_routines`, and takes one on with `claim_routine`. An app has at most 5, and one routine's instructions are at most 8,000 bytes. The migration `0007_routines.sql` adds the table.

Adding a routine, or changing what the owner reads of one, waits for the owner's approval, and the approval page says what the agent will keep doing, and for a change what is new, what changes and what goes. Rewording the instructions and removing a routine apply at once. The app's page lists each routine with who does it and "Ask <agent> to do it now". A routine that no agent does makes a live app need attention, with "Give it to an agent" and "Stop expecting it". Revoking an agent in Settings names the routines that go quiet. A copy of an app carries its routines with no agent doing them, and a copy given to another person carries them without their instructions.

Settings has "How I like my apps": one note in your own words, at most 1,500 characters, that every agent you connect reads. `list_apps` now answers `{apps, preferences}`. The note is not readable by an app, its pages or its script, it changes nothing about what waits for approval, and it is in the account's export. The migration `0008_preferences.sql` adds its column.

Settings and an app's page are shorter. In Settings, passkeys with "Sign out everywhere", "Your data" (the export and "Delete my account") and "Send feedback" are now rows that open their own screens. On an app's page, Versions with "Clone with git", Copies, Signed-in devices and "Report a problem" are rows under "More".

Handroll no longer shows "Update ready" after nearly every release. Once the page knows of a newer build, the next screen you open loads it, unless a write is still being sent or you are offline. The button shows only when a newer build has been known for 24 hours.

Fixed: a record just added could go missing from an app's list, until something else changed, when the server refused the write once and the service worker sent it again while the page read the list. `client/client.js` now reads the queue of writes before and after a read of records.

If you deployed before this: there is nothing to set. The two migrations run with the deploy.

## Needs attention, cron schedules, and fuller terms and privacy pages

An app that needs its owner now says so in one place. Its tile reads "Needs attention" in place of "Needs a fix", and its page opens with a block that lists each reason with what settles it: its script stopped after failing, a key its script names is not saved, a connection has lapsed, or its script was never given what it may do. The badge on the Apps tab and on the home screen icon counts the approvals that wait plus the apps that need attention. A link from the app's page to Settings fills in the key's form and leads back to the app. `list_apps` and `get_app` give each app an `attention` list, and `script_paused` is gone from the list of apps.

While a key a script names is not saved, or its connection has lapsed, the script's schedule and record changes do not run it. Nothing counts as a failure, and nothing is caught up once the key is saved. `run_script` and `dry_run_script` still run.

A script's schedule is now a cron expression and a time zone: `{"cron": "30 7 * * 1-5", "tz": "Europe/London"}` is 7:30 on weekdays. Five fields and an IANA zone, both required, and hourly or slower: a schedule with two runs less than 60 minutes apart is refused (`LIMITS.schedule_gap_minutes`). An agent that sends `"hourly"` or `{"daily": 7}` is now refused with `invalid`. A schedule stored in an old form still runs, and an approval asked for in an old form can still be approved; a later release rewrites what is stored. The approval page reads "Recipes may run code every day at 7:00", and no longer names the time zone.

`/terms` and `/privacy` are much longer, and dated: the terms add a minimum age of 18, pre-orders and refunds, copyright complaints, a liability cap and governing law, and the privacy note adds what it had left out, cookies and browser storage among it. The join screen's tick now reads "I am 18 or older", and `TERMS_VERSION` is `2026-12-07`. Both pages still describe the hosted Handroll and name its company: write your own before you turn `POLICIES` on. Deleting an account now also revokes the OAuth grants of its agents.

An app's page has "Report", which sends feedback that names the app.

For an iOS app, which is not built yet: a signed-out request for `/` whose user agent carries `HandrollApp` is sent to `/signin`, a page opened with `?source=ios` counts as installed, the saved Apps list is dropped when another person signs in on the same browser, and inside that app the Apps screen tells it the list of apps. `/s/me` now carries the owner's `id`, and deletes a session cookie the server no longer knows, in every browser.

If you deployed before this: there is nothing to set, and no migration. Tell any agent that sets a script's schedule to send the new form.

## Examples, copies, export, feedback and account removal

A new account's first screen now offers a gallery of example apps, and adding one installs it in the account, published, with no approval to wait for. An agent can read the same examples with `get_example`.

An app's page has "Give a copy": it makes a link that adds a copy of the app to another person's account, with the app's files as they were when the link was made, and none of its records or script grants. A link works once, and can be cancelled.

Settings has Export, which downloads the whole account as one JSON file: every app with the files of every version it keeps, every record (trashed ones too), event, approval, request, script run and outbound request, and the connector keys and connections by name, without their values. Settings also has "Send feedback", and an admin sees everyone's feedback under Admin.

Settings has "Delete my account". It asks for the passkey again and the typed username, then ends every sign-in and agent, deletes every app, record and repository of the account, and keeps the username taken. Commits pushed to an app's repository and never synced are deleted with it. The admin can release a removed account's username 90 days after the account was removed; until then the Removed accounts screen shows the day it becomes possible. The migration `0006_removed.sql` makes the database refuse any write for a removed account.

The per-account rate limits are approximate, as Cloudflare's rate limiting is: a brake on a flood. The exact caps on an account are its limits.

If you deployed before this: there is nothing to set. The migration runs with the deploy.

## Apple's association file, for an iOS app

Handroll can now serve `/.well-known/apple-app-site-association`, the file an iOS app needs before it may use Handroll's passkeys and open Handroll's links. Set `IOS_APP_IDS` to the app's ID, as `<team ID>.<bundle ID>`, with commas between several. The file keeps the sign-in, grant, OAuth and agent paths in the browser.

If you deployed before this: there is nothing to do. With `IOS_APP_IDS` missing or empty the path is a 404, as it was.

## Limits for each account, device sign-out, privacy and terms pages

Each account now has limits of its own, across all its apps: 20 apps, 250 MB of app files, 20,000 records, 50 MB of record data and 5 connected agents. An app or a record in the trash does not count. A change that would pass a limit is refused with `quota`. Each account also has a daily cap of 100 AI requests and 50 notifications, beside the caps each app already had. Record writes are limited to 120 a minute for each account, and an account's agents now share one allowance of MCP requests. A refusal says how long to wait (`rate_limited`, with `retry_after`). The numbers are `LIMITS` in `src/contract.ts`.

An installed app's sign-in now ends when the app is not used for 90 days, and each use starts the 90 days again. The app's page in Handroll lists its signed-in devices, and you can sign one out. The migration `0005_limits.sql` gives every sign-in from before 90 days from the day it runs.

`/privacy` and `/terms` are new pages, linked from the landing page. Setting `POLICIES` to `"true"` makes the join screen link both and ask for a tick before an account is made. The words in `web/public/privacy.html` and `web/public/terms.html` describe the hosted Handroll: write your own before you turn `POLICIES` on.

Inside the Android app, Install on an app's page now opens the install page in the phone's default browser, where installing works, in place of the in-app browser. The install page no longer offers "Open it in Chrome", a link Chrome never followed.

The guide an agent reads before it builds has a new part, "Designing the screens": layout, type, colour, motion, words and touch, and the checks to run in the preview before publishing. `client/base.css` now gives every app the defaults that part describes, such as buttons that give under the finger, dialogs and toasts that fade, and long words that wrap.

Underneath: the super app's API calls are typed from the server's routes, the time limits for scripts, git and push are written with Effect inside `src/core`, and the code is formatted with oxfmt and linted with oxlint.

One account can now sign in with a code in place of a passkey, for an app store's reviewer, who can hold no passkey. It is off unless you set both `REVIEW_OWNER`, that account's id, and the secret `REVIEW_CODE`.

If you deployed before this: add `POLICIES` and `REVIEW_OWNER` to your `wrangler.jsonc` only if you want them. Both are off when missing.

## A deploy that would not answer now fails, and says how to fix it

A deploy onto a domain with no DNS records used to end well, and the domain did not resolve. So did a deploy whose `BASE_HOST` still said `example.com`: it had no routes and answered nothing.

`pnpm run deploy` (`scripts/deploy.mjs`) now checks before it changes anything: the domain is set, the database and namespace ids are real, a new Worker has a setup secret, and the domain's two DNS records exist and are proxied. Then it applies the migrations, deploys, and asks the deployed Handroll for its pages. When any of that fails the build fails, and the log ends with a block that starts `DEPLOY FAILED:` and gives the command that fixes it. A deploy that works ends with `DEPLOYED: https://<your domain> answers`.

`docs/deploy.md` opens with every step in one table, has the command for each step you do by hand, and lists each failure with its fix. The Deploy to Cloudflare form says that the two DNS records come first.

If you deployed before this: the `deploy` script in `package.json` is now `node scripts/deploy.mjs`, which runs the migrations itself. Keep your own `wrangler.jsonc` as before.

Also in this release: an app's install page shows the steps by hand as numbered pictures, for Android when Chrome offers no install prompt and for iPhone and iPad. And where the screens named the installed app as the one acting, they now say "You" in place of "Your phone".

## Accounts, and every app at its owner's own address

Handroll now has accounts. Each person has a username and signs in with passkeys. The first account is the admin, who invites others with single-use links, makes a recovery link for someone who has lost every passkey, and can suspend an account. Nobody sees another account's apps or records. Adding a passkey now asks for one you already have, a passkey can be removed, and "Sign out everywhere" ends every session.

Every app is now served at `<app>--<username>.example.com`, and its draft at `<app>--<username>--preview.example.com`, so two people can each have an app called `recipes`. The first time you open an app on a device, it sends you to your Handroll to confirm with a passkey, and back.

If you deployed before this: the update makes your account the admin, and you pick a username the next time you sign in. Your apps, records, saved keys and connected agents stay. Each app's old address stops answering, and the sign-ins and notification subscriptions of installed apps are removed. So open each installed app online once before you update, so that nothing is waiting to be sent. After the update, remove it from the home screen, open its new address, install it again and turn notifications on again.

Also new: a script can reach a service whose key buys a short-lived token, such as Garmin's Personal API (`token_path` on a `hosts` grant; `client/guide.md` says how), and an app's new icon shows in Handroll right away.

## The README's demo is one real session: a game asked for, made, changed

The README opened on a recording of a tool call and a sample Bookmarks app. It now shows one session on a phone: a person asks Claude for a game, approves it, and has it on the home screen twelve minutes later, then asks for a change and plays that. Two recordings and five screenshots tell it, cropped and not otherwise edited.

Beneath the demo are screenshots of four other apps made with Handroll. Beside "Connect your agent" is one of Settings, with four agents connected.

`docs/media/demo.gif` and `docs/media/demo.mp4` are gone. The new recordings and screenshots are in `docs/media/`.

## A security policy and a contributing guide

`SECURITY.md` says how to report a vulnerability in private, what to expect after you do, what is in scope and which risks are accepted for now. `CONTRIBUTING.md` says how a change reaches this repository: as an issue, since each release arrives here as one snapshot and a pull request cannot be merged.

## The Deploy to Cloudflare button asks for your domain and one secret

The button's form asked for every setting, and would not go on while the ones meant to stay empty were empty. `wrangler.jsonc` now names one setting, `BASE_HOST`, your domain. Every other one has a default in `vite.config.ts`.

The build also makes the two routes from `BASE_HOST`, so there are no routes to write in `wrangler.jsonc`. To set your own, add `routes` there and the build leaves them alone.

The form also asked for four secrets. It now asks for one, the setup secret, which you choose. The deploy makes the key pair for notifications and the key that saved connector keys are encrypted under, for a Worker that lacks them, and never replaces the ones a Worker has (`scripts/deploy.mjs`). `docs/deploy.md` says what that means if you delete the Worker, and how to hold the keys yourself.

For local runs, `node scripts/secrets.mjs > .dev.vars` makes all four secrets. It replaces the script that made only the key pair.

The steps for deploying moved from the README to `docs/deploy.md`, and the two DNS records now come before the button, so a new Handroll answers as soon as its first deploy ends.

If you deployed before this: when you take this version, keep your own `wrangler.jsonc`. Its routes and settings go on working as they are.

## New package releases wait a week

pnpm now resolves only to package releases that are at least a week old (`minimumReleaseAge` in `pnpm-workspace.yaml`), since most malicious releases are pulled from the registry within days. Installing from the lockfile is unchanged. To take a newer release sooner, name the package in `minimumReleaseAgeExclude`.

## Handroll: apps your agent builds, in your own Cloudflare account

The first public release. Your AI agent builds small personal web apps over MCP, you approve each one with a passkey, and the app installs on your phone. Its data lives as typed records in a database in your own Cloudflare account.

The Deploy to Cloudflare button in the README sets up a copy of your own: the Worker, its database, its storage and its secrets. `docs/deploy.md` says what the button needs and what to do after it.
