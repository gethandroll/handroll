# Connect Your AI Agent to Handroll

Handroll is a remote [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server. Connect your agent once and it can build, preview and change your apps and read and write their records.

* **Server URL:** `https://example.com/mcp` (put in your own Handroll's domain)
* **Transport:** Streamable HTTP
* **Authentication:** OAuth, approved in your browser with your passkey
* **Protocol:** MCP revision 2026-07-28, and earlier revisions

A client that loads skills gets the authoring guide as the skill `build-a-handroll-app`. A client that follows tasks hears of your approvals by itself; any other gets the approval link to pass on.

## Supported Agents at a Glance

"How far" is the furthest step a person reached following the steps below: Connected (tools listed), Built (made an app) or Installed (put it on a phone).

| Client | Tested on | How far | What does not work | Where to add it |
| ----- | ----- | ----- | ----- | ----- |
| **Claude** | Dec 3, 2026 | Installed | Nothing found | The **Add Handroll to Claude** button in Handroll, or **Customize → Connectors → Add custom connector** |
| **ChatGPT** | Dec 3, 2026 | Installed | Nothing found | `chatgpt.com/plugins` → **+ → Add custom MCP server** |
| **Gemini** | Dec 3, 2026 | Installed | Nothing found | `gemini.google.com` → **Settings → Connected Apps → Custom apps** |
| **Gemini CLI** | Not yet | — | — | `gemini mcp add --transport http`, or `mcpServers` in `settings.json` |
| **Muse** | Not yet | — | — | Ask Muse in a chat to create a custom connector |
| **Grok Bot** | Not yet | — | — | `grok.com/connectors` → **New Connector → Custom** |

## Setup by Agent

Each section follows the client's own documentation, read on Dec 9, 2026. Where a menu has changed, the client's page is right. Every client ends the same way: Handroll's page opens in your browser and you approve with your passkey.

### Claude

Claude on the web, Desktop and Code, on every plan ([custom connectors](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)). On Team or Enterprise, an owner adds the connector under **Organization settings → Connectors** first.

The quickest way is **Add Handroll to Claude** on the super app's "Connect an agent" card. It opens Claude's **Add custom connector** box already filled in ([link form](https://claude.com/docs/connectors/building/directory-vs-custom)):

```text
https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Handroll&connectorUrl=https%3A%2F%2Fexample.com%2Fmcp
```

Review the values, choose **Add**, then **Connect**. By hand:

1. **Customize → Connectors**, **+ Add**, **Add custom connector**.
2. Name **Handroll**, URL `https://example.com/mcp`, **Continue**.
3. Keep **OAuth**, choose **Add**, then **Connect**, and approve.
4. Turn Handroll on in a chat from the `+` menu.

**Claude Code** uses connectors from your `claude.ai` account. To add Handroll to Claude Code alone ([docs](https://code.claude.com/docs/en/mcp)), run this, then `/mcp` to sign in:

```sh
claude mcp add --transport http handroll https://example.com/mcp
```

### ChatGPT

OpenAI documents this for Business, Enterprise and Edu, on the web, for workspace owners and admins unless they allow members ([custom MCP servers](https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta), [connect your plugin](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt)).

1. At `chatgpt.com/plugins`, choose **+**, then **Add custom MCP server**.
2. Name **Handroll**, a short description, and under **Connection** `https://example.com/mcp`.
3. Choose OAuth, tick **I understand and want to continue**, then **Create as a plugin**.
4. Review the tools, install, and approve.
5. In a new chat, type `@` and pick **Handroll**.

### Gemini

Needs a personal Google Account, age 18+, in the US, with Gemini history on and English as the language. Added on the web, it works in the mobile app too ([custom apps](https://support.google.com/gemini/answer/17209137)).

1. On `gemini.google.com`, open **Settings → Connected Apps** (or **Personal Intelligence → Connected Apps**).
2. Under **Custom apps**, choose **Add a custom app**, enter `https://example.com/mcp`, and leave **Advanced features** closed.
3. Choose **Next** and approve.
4. In a chat, type `@` and pick **Handroll**.

### Gemini CLI

Now for Gemini Code Assist Standard and Enterprise only. Sign-in needs a browser on the same computer, so not over plain SSH ([MCP servers](https://geminicli.com/docs/tools/mcp-server/)).

```sh
gemini mcp add --transport http handroll https://example.com/mcp
```

Or add it to `mcpServers` in `settings.json`, with `httpUrl` (`url` means the older SSE transport):

```json
{
  "mcpServers": {
    "handroll": {
      "httpUrl": "https://example.com/mcp"
    }
  }
}
```

Then run `/mcp auth handroll` and approve.

### Muse

Unconfirmed and untried: Meta's [Connectors page](https://www.meta.com/help/artificial-intelligence/1687253048996149/) did not load in full, and nothing found says Muse takes a remote MCP server by address.

1. Open **Settings → Connectors**.
2. Add a custom connector for `https://example.com/mcp`, and approve.

### Grok Bot

Available to all Grok users. On Business or Enterprise an admin adds it in the console first (**+ Add Connector → Other**) ([connectors](https://docs.grok.com/grok/connectors), [management](https://docs.grok.com/grok/connector-management)).

1. At `grok.com/connectors`, choose **New Connector**, then **Custom**.
2. Enter `https://example.com/mcp`, and approve.

## Starter Prompt

Optional: your agent gets instructions when it connects. To start building, paste this (the "Connect an agent" card offers it to copy).

```text
Handroll is my personal app platform. Each app is a small web app installed on my phone or computer plus the records it keeps, and you build and maintain those apps for me over MCP.

1. Call list_apps to see what already exists.
2. Read the authoring guide before you propose or build anything: load the skill "build-a-handroll-app", or call read_guide (the same text).
3. Before you call create_app, settle the app with me: what it is for, what it stores, its name and look, and anything you would keep doing with its records once it is live. Offer me choices where my taste matters. If I say to just build it, decide yourself and tell me what you chose.
4. Creating an app, publishing a new version of one that is live, and changing what an app stores or adding to what it may do need my approval, on a Handroll page with my passkey. If a call comes back "pending", give me its link and wait; get_approval tells you what I decided.
5. Upload files with write_app_files, then call preview_app, open the URL in your own browser, look at the result and iterate. Publish only after you have seen it work.
6. If Handroll blocks you, trips you up or sends you down a dead end, or you have an idea to make it better, tell its builders with submit_feedback.
```
