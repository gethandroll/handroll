# Connect Your AI Agent to Handroll

Handroll is a remote [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server. Connect your agent once and it can build, preview and change your apps and read and write their records.

* **Server URL:** `https://example.com/mcp` (put in your own Handroll's domain)
* **Transport:** Streamable HTTP
* **Authentication:** OAuth, approved in your browser with your passkey
* **Protocol:** MCP revision 2026-07-28, and earlier revisions

A client that loads skills gets the authoring guide as `build-a-handroll-app`. One that follows tasks hears of your approvals itself; others get a link to pass on.

## Supported Agents at a Glance

"How far" is the furthest a person got: Connected (tools listed), Built (made an app) or Installed (put it on a phone).

| Client | Tested on | How far | What does not work | Where to add it |
| ----- | ----- | ----- | ----- | ----- |
| **Claude** | Dec 3, 2026 | Installed | Nothing found | Its tile in Handroll, or **Customize → Connectors** |
| **ChatGPT** | Dec 3, 2026 | Installed | Nothing found | Its tile in Handroll, or **Plugins** in ChatGPT |
| **Gemini** | Dec 3, 2026 | Installed | Nothing found | `gemini.google.com` → **Settings → Connected Apps → Custom apps** |
| **Gemini CLI** | Not tested | — | — | `gemini mcp add --transport http` |
| **Codex** | Not tested | — | — | `codex mcp add --url` |
| **Muse** | Dec 23, 2026 | Connected | Nothing found | Ask Muse in a chat |
| **Grok** | Not tested | — | — | `grok.com/connectors` → **New Connector → Custom** |
| **Grok Bot** | Dec 22, 2026 | Connected | Nothing found | Ask Grok Bot in a chat |

## Setup by Agent

Each section but Muse's follows the client's own documentation, read on Dec 27, 2026. If a menu has changed, follow that. Every client ends on Handroll's page: approve with your passkey.

### Claude

Web, Desktop and Code, on every plan ([custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp): one on Free). On Team or Enterprise, an owner adds it under **Organization settings → Connectors** first.

The super app's "Connect an agent" card has a tile for each agent but Gemini CLI.

**On the hosted Handroll** Claude's opens [its directory listing](https://claude.ai/directory/connectors/handroll). Choose **Connect to Claude** or **Add**, and approve. Or search under **Customize → Connectors** ([steps](https://claude.com/docs/connectors/getting-started)).

**On your own** it opens Claude's **Add custom connector** box filled in ([link form](https://claude.com/docs/connectors/building/directory-vs-custom)):

```text
https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Handroll&connectorUrl=https%3A%2F%2Fexample.com%2Fmcp
```

Choose **Add**, then **Connect**. By hand:

1. **Customize → Connectors**, **+ Add**, **Add custom connector**.
2. Enter `https://example.com/mcp`, **Continue**.
3. Name it **Handroll**, keep **OAuth**, choose **Add**, then **Connect**, and approve.

Turn it on from a chat's `+` menu.

**Claude Code**, signed in to the same account, has your `claude.ai` connectors. To add Handroll there alone ([docs](https://code.claude.com/docs/en/mcp)), untried:

```sh
claude mcp add --transport http --scope user handroll https://example.com/mcp
claude mcp login handroll
```

### ChatGPT

**On the hosted Handroll** the tile opens [its listing](https://chatgpt.com/plugins/plugin_asdk_app_6b217ab5d02c8191a0af36b25a789653). Choose **Install plugin** or **Connect**, and approve (untried; [plugins](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt)).

**On your own,** on the web, on Plus. At work an admin adds it ([custom MCP servers](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)).

1. At `chatgpt.com/plugins`, choose **Add**, then **Add custom MCP server**.
2. Name **Handroll**, and under **Connection** `https://example.com/mcp`.
3. Choose OAuth, tick the box, then **Create as a plugin**.
4. Install, and approve.

In a chat, type `@Handroll`.

### Gemini

Needs a personal Google Account, 18+, US, English, history on. Added on the web, it works on phones too ([custom apps](https://support.google.com/gemini/answer/17209137)).

1. On `gemini.google.com`, open **Settings → Connected Apps** (or **Personal Intelligence → Connected Apps**).
2. Under **Custom apps**, enter `https://example.com/mcp`. With a custom app already there, choose **Add a custom app** first.
3. Choose **Next** and approve.
4. In a chat, type `@` and pick **Handroll**.

### Gemini CLI

Needs Gemini Code Assist Standard or Enterprise, or a paid API key ([who can use it](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)), and a local browser ([MCP servers](https://geminicli.com/docs/tools/mcp-server/)).

```sh
gemini mcp add --scope user --transport http handroll https://example.com/mcp
```

Run `/mcp auth handroll` and approve.

### Codex

Untried ([MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)).

```sh
codex mcp add handroll --url https://example.com/mcp
codex mcp login handroll
```

### Muse

Building from it is untried. [Meta](https://www.meta.com/help/superintelligence/1687253048996149/) publishes few steps; these are what we saw.

Muse asks for a public Client ID, one for each Handroll. On your own, make it once:

```sh
curl https://example.com/oauth/register -H 'content-type: application/json' -d '{"client_name":"Muse","redirect_uris":["https://agent.meta.ai/api/hatch/oauth/callback","https://muse.ai/api/hatch/oauth/callback"],"token_endpoint_auth_method":"none"}'
```

Put its `client_id` in `MUSE_CLIENT_ID` in `wrangler.jsonc`, and deploy. It lapses after 90 days without use.

First sign in at [muse.ai](https://muse.ai) in your browser, even with the app.

1. Ask Muse in a chat to create a custom connector for `https://example.com/mcp`, and say "Streamable HTTP, OAuth".
2. Choose **Connect**, enter the Client ID from Handroll's Muse tile, choose **Add**, and approve.

### Grok

Untried ([Grok's page](https://docs.grok.com/grok/connectors)). On Business or Enterprise [an admin adds it first](https://docs.grok.com/grok/connector-management).

1. Open [grok.com/connectors](https://grok.com/connectors) and choose **New Connector → Custom**.
2. Enter `https://example.com/mcp`, sign in, and approve.

### Grok Bot

[An app apart from Grok](https://grok.com/product/bot), on [some paid plans](https://docs.grok.com/grok-bot/faq#how-much-does-grok-bot-cost). Building from it is untried.

1. In a chat, ask it to add the MCP server at `https://example.com/mcp`. Or [on a computer](https://docs.grok.com/grok-bot/computer-and-apps#connect-an-app): **Connect apps → Add a custom connector**, name **Handroll**, **Remote HTTPS**, the address as **Server URL**, **Add plugin**.
2. Approve in the browser within about 10 minutes.

## Starter Prompt (Optional)

```text
Handroll is my personal app platform. Each app is a small web app installed on my phone or computer plus the records it keeps, and you build and maintain those apps for me over MCP.

1. Call list_apps to see what already exists.
2. Read the authoring guide before you propose or build anything: load the skill "build-a-handroll-app", or call read_guide (the same text).
3. Before you call create_app, settle the app with me: what it is for, what it stores, its name and look, and anything you would keep doing with its records once it is live. Offer me choices where my taste matters. If I say to just build it, decide yourself and tell me what you chose.
4. Creating an app, publishing a new version of one that is live, and changing what an app stores or adding to what it may do need my approval, on a Handroll page with my passkey. If a call comes back "pending", give me its link and wait; get_approval tells you what I decided.
5. Upload files with write_app_files, then try the draft: run_preview plays it in Handroll's own browser and returns its console, with pictures if you can see them, and preview_app gives a link to open in yours. Look at the result and iterate. Publish only after you have seen it work.
6. If Handroll blocks you, trips you up or sends you down a dead end, or you have an idea to make it better, tell its builders with submit_feedback.
```
