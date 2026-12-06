// @kept/shared — every word kept says to an agent (E09 D12). The prompt a
// human pastes, the MCP tool descriptions, the skill's `SKILL.md`, the per-agent
// setup steps on `/agents`, `/install.sh`, `/llms.txt` and the Hermes skills
// index are all built here, so the server, the docs and the skill cannot drift.
// `lib/agents/copy-single-source.test.ts` fails if this copy appears anywhere
// else; the skill repo's `SKILL.md` is generated from `skillMarkdown`.
//
// Everything that names a URL takes `base` — the landing origin
// (`https://kept.host` in prod, the dev apex on dev) — from the
// caller's configuration. The one exception is `remixPrompt`, whose
// "publish with kept" link is always `KEPT_PROD_ORIGIN` (E10 Q15): it travels
// in a copied prompt, so it must name where a stranger's agent should publish.
//
// D11: kept builds for coding agents and Claude chat (a custom connector off the
// same MCP server). There is no ChatGPT app, connector, card or copy — this
// comment is the one place the name appears.

import { DRAFT_TTL_DAYS, KEPT_PROD_ORIGIN, MAX_PAGE_BYTES } from "./constants";
import { INLINE_BODY_MAX_BYTES } from "./files";
import { limitsFor } from "./plans";
import { webGlobals } from "./web-globals";

/** The public skill repo (Q1: source in this monorepo's `skill/`, mirrored there). */
export const SKILL_REPO = "kept-host/skill";

/** The skill's name — its folder in every agent's skills directory. */
export const SKILL_NAME = "kept";

/** The skills.sh install — Codex, Claude Code, Cursor, OpenCode, Gemini CLI and more. */
export const SKILL_INSTALL_COMMAND = `npx skills add ${SKILL_REPO} --skill ${SKILL_NAME} -g`;

/** Where `/install.sh` downloads `SKILL.md` and `scripts/publish.sh` from. */
export const SKILL_SOURCE_URL = `https://raw.githubusercontent.com/${SKILL_REPO}/main/skills/${SKILL_NAME}`;

/** The env var the skill, the MCP setups and the REST examples read a key from. */
export const API_KEY_ENV = "KEPT_API_KEY";

export function mcpUrl(base: string): string {
  return `${base}/mcp`;
}

/** The no-npm install: `/install.sh` piped to `sh`. */
export function installCommand(base: string): string {
  return `curl -fsSL ${base}/install.sh | sh`;
}

const MB = 1024 * 1024;

/** The free-plan numbers the copy quotes — never literals. */
function freeLimits() {
  const free = limitsFor("free");
  return {
    keptPages: free.keptPages,
    siteMb: Math.round(free.siteBytes / MB),
    siteFiles: free.siteFiles,
    fileMb: Math.round(free.fileBytes / MB),
  };
}

// --- The prompt (PRD §5.5) ---------------------------------------------------

/** The one line a human pastes into any agent. The landing (E13) copies this. */
export function agentPrompt(base: string): string {
  return (
    "Publish this with kept (free, no account). If you have shell access, run: " +
    `\`${SKILL_INSTALL_COMMAND}\`, then use the kept skill. Otherwise POST the HTML ` +
    `as JSON {"html": "…"} to ${base}/api/publish. Give me the live link and the claim link.`
  );
}

// --- MCP tool descriptions (PRD §5.3; Q2: the keyless token is `manage_token`) -

/**
 * E10 Q16: an agent that fetches its page back sees bytes it did not send. One
 * line, no domain, in the skill and `/llms.txt`.
 */
export const BADGE_NOTE = "kept adds a small badge to HTML pages it serves; your stored file is unchanged.";

const DRAFT_NOTE = `A draft serves for ${DRAFT_TTL_DAYS} days unless the human keeps it.`;

/** What a tool call may carry — free-plan numbers, the caps every caller has at least. */
function limitsNote(): string {
  const free = freeLimits();
  return (
    `Limits: ${free.siteMb} MB and ${free.siteFiles} files per site, ${free.fileMb} MB per file, ` +
    `${Math.round(MAX_PAGE_BYTES / MB)} MB per HTML file, ${Math.round(INLINE_BODY_MAX_BYTES / MB)} MB per call. ` +
    "Static web files only (HTML, CSS, JS, JSON, text, images, fonts, audio, video, 3D models, wasm); send binary files with " +
    "`encoding: \"base64\"`."
  );
}

const REPLACE_NOTE =
  "It replaces the whole site: send every file again, because any file you leave out is deleted.";

/** The two ways a site's bytes reach kept over MCP — what publish, replace and the server instructions lead with. */
const UPLOAD_ROUTE =
  "If you can run shell commands, don't put file contents in this call: call `create_upload`, run its " +
  "`command` from the site's folder, then pass the `upload_id` here. Inline `html` or `files` is for small " +
  "pages when you have no shell.";

/** What `create_upload` does, for both tool sets; `scope` says who may use the upload_id. */
function createUploadDescription(scope: string): string {
  return (
    "Get a one-time URL to upload a site as a .zip, so its files never pass through this conversation. " +
    "Returns upload_id, upload_url, expires_at, max_bytes and command. Run `command` in a shell from the " +
    "site's folder (`index.html` at its root): it zips the folder and PUTs the zip to upload_url with curl. " +
    `Then call publish_page or replace_page with \`upload_id\`. The URL takes one zip of up to max_bytes ` +
    `until expires_at; the upload_id works once, ${scope}.`
  );
}

/**
 * The shell line `create_upload` returns: zip the folder the agent `cd`s into
 * (a fresh zip — `zip -r` would add to a stale one) and PUT it to `uploadUrl`.
 * `<your site folder>` is literal: the agent fills it in.
 */
export function uploadCommand(uploadUrl: string): string {
  return (
    "cd <your site folder> && rm -f /tmp/kept-site.zip && zip -qr /tmp/kept-site.zip . && " +
    `curl -fsS -T /tmp/kept-site.zip '${uploadUrl}'`
  );
}

/** The MCP server's `instructions` (both tool sets): the two routes, briefly. */
export const MCP_SERVER_INSTRUCTIONS =
  "kept publishes HTML pages and static sites to a public link. If you can run shell commands, never put " +
  "file contents in a tool call: call create_upload, run its command from the site's folder, then call " +
  "publish_page or replace_page with the upload_id. Without a shell, send small pages inline as `html` or " +
  "`files`. Always show the human the links publish_page returns.";

/**
 * `/agents`' note on big sites and chat sandboxes. `appHost` is the host
 * create_upload's URLs are on (`app.kept.host` in prod), from configuration.
 */
export function bigSitesNote(appHost: string): string {
  return (
    "An agent that can run shell commands uploads a big site as one zip through MCP's create_upload, so no " +
    "file passes through the conversation. A chat app's code sandbox can do the same only if it may reach " +
    `${appHost}: allow that domain in the app's code-execution network settings. Otherwise the agent sends ` +
    "the page inline, which suits small pages."
  );
}

export const MCP_TOOL_DESCRIPTIONS = {
  keyless: {
    publish_page:
      `${UPLOAD_ROUTE} Publish an HTML page or a static site to kept and get a public link. Pass \`html\` ` +
      "for one page, or `files` (path + content, `index.html` at the root) for a site; set `spa` for " +
      "client-routed apps. " +
      "Optional provenance: title, model, tool, prompt, readme, source_url. Returns live_url, claim_url, " +
      `manage_token, expires_at and expires_in. ${DRAFT_NOTE} Always show the human both links; keep ` +
      `manage_token to change or delete the page later instead of publishing again. ${limitsNote()}`,
    replace_page:
      `${UPLOAD_ROUTE} Replace the content of a page you published, keeping its URL. Pass its ` +
      "`manage_token` and the new `upload_id`, `html` or `files`; an upload_id from another MCP session is " +
      `not found. ${REPLACE_NOTE} Use this to iterate instead of publishing a new page.`,
    create_upload: createUploadDescription("only in this MCP session"),
    get_page:
      "Read a page you published by its `manage_token`: its live_url, claim_url, expiry, whether it has " +
      "been kept, its file_count, and its provenance.",
    delete_page:
      "Stop serving a page you published, by its `manage_token`. The link stops working. Only when the " +
      "human asks.",
  },
  keyed: {
    publish_page:
      `${UPLOAD_ROUTE} Publish an HTML page or a static site into the human's kept account. Pass \`html\` ` +
      "for one page, or `files` (path + content, `index.html` at the root) for a site; set `spa` for " +
      "client-routed apps. " +
      "Optional provenance: title, model, tool, prompt, readme, source_url. Returns live_url, studio_url, " +
      "slug, kept and expires_at. The page is kept if the account has a free slot, else it lands as a " +
      `draft (kept: false). ${DRAFT_NOTE} ${limitsNote()} Pro accounts have higher limits.`,
    replace_page:
      `${UPLOAD_ROUTE} Replace the content of a page in the account, keeping its URL. Pass its \`page\` ` +
      `(the slug) and the new \`upload_id\`, \`html\` or \`files\`. ${REPLACE_NOTE} Use this to iterate ` +
      "instead of publishing a new page.",
    create_upload: createUploadDescription("for this account"),
    list_pages:
      "List the account's pages, newest first. Pass `cursor` from the previous answer's next_cursor to " +
      "page through.",
    get_page: "Read one page in the account by its `page` (the slug): links, kept or draft, file_count, provenance.",
    delete_page:
      "Stop serving a page in the account, by its `page` (the slug). The link stops working. Only when " +
      "the human asks.",
  },
} as const;

// --- SKILL.md (PRD §5.1) -----------------------------------------------------

/** The skill's `SKILL.md`, frontmatter included. `skill/skills/kept/SKILL.md` must equal `skillMarkdown(prod)`. */
export function skillMarkdown(base: string): string {
  const free = freeLimits();
  return `---
name: ${SKILL_NAME}
description: Publish HTML pages and static sites to kept and get a public link. Use when the user wants a link to a page, a site, a demo, a game or a dashboard you made.
---

# kept

kept hosts static pages for free at \`{name}.${base.replace(/^https?:\/\//, "")}\`. No account is needed to publish.

## When to use

The user wants a shareable link to something you built as HTML: a page, a static site, a demo, a game, a dashboard, a report.

## How

Run \`scripts/publish.sh <file-or-folder>\`.

- A file publishes as one page. A folder publishes as a site and needs \`index.html\` at its root.
- Add \`--spa\` for client-routed apps, so unknown paths serve \`index.html\`.
- Add \`--title "…"\` to name the page.

If kept's MCP tools are connected too, they follow the same rules; with a shell, this script is the shortest path for a folder.

${BADGE_NOTE}

## Always

Show the user **both links**: the live link, and the claim link. Say the page is a draft that serves for ${DRAFT_TTL_DAYS} days until they open the claim link and keep it.

## Iterating

Change the page you already published instead of publishing again:

- \`publish.sh --replace <manage_token> <path>\` for a page published without an account (the script remembers tokens in \`~/.kept/drafts.json\`).
- \`publish.sh --page <slug> <path>\` for a page in the user's account.

Only when the user asks to take a page down: \`publish.sh delete <manage_token>\`, or \`publish.sh delete --page <slug>\`.

## The user's account

If \`${API_KEY_ENV}\` is set or \`~/.kept/credentials\` exists, pages go straight into the user's account: kept if a slot is free, else a draft. There is no claim link then; show the live link and the studio link.

If the user asks to publish to their account and there is no key, run \`publish.sh login <email>\`, ask the user for the 6-digit code kept emails them, then run \`publish.sh login --code <code>\`. Never print the key.

## Provenance

Pass \`--model\` with the model you are. If the user agrees, pass \`--prompt\` with what they asked for, and a short \`--readme\` on how the page was made.

## Limits

- Drafts serve for ${DRAFT_TTL_DAYS} days; a free account keeps ${free.keptPages} pages forever.
- A site: up to ${free.siteMb} MB and ${free.siteFiles} files, ${free.fileMb} MB per file.
- Too many publishes in an hour, or kept has paused publishing (\`publishing_paused\`): the script exits 3 and prints how long to wait.
- kept refuses phishing, malware, scams and illegal content: ${base}/legal/acceptable-use.

## No shell

POST the HTML as JSON \`{"html": "…"}\` to \`${base}/api/publish\`, or use the MCP server at \`${mcpUrl(base)}\`.
`;
}

// --- Per-agent setup (PRD §5.5; Q-PRD-3: Claude chat is the last tab) ---------

export interface AgentSetupStep {
  /** One plain sentence above the code. */
  readonly note: string;
  /** What the human copies; null when the step is prose only. */
  readonly code: string | null;
}

export interface AgentSetup {
  readonly id: "codex" | "claude-code" | "cursor" | "any" | "http" | "claude-chat";
  readonly name: string;
  readonly install: AgentSetupStep;
  readonly mcp: AgentSetupStep;
  readonly account: AgentSetupStep;
  readonly testPrompt: string;
}

const TEST_PROMPT = "Make a one-page site about tide pools and publish it with kept.";

function cursorMcpJson(base: string, withKey: boolean): string {
  const server = withKey
    ? { url: mcpUrl(base), headers: { Authorization: `Bearer \${env:${API_KEY_ENV}}` } }
    : { url: mcpUrl(base) };
  return JSON.stringify({ mcpServers: { kept: server } }, null, 2);
}

/** `/agents`' tabs, in order. */
export function agentSetups(base: string): readonly AgentSetup[] {
  const skillStep: AgentSetupStep = {
    note: "Install the kept skill once. Your agent uses it whenever you ask for a link.",
    code: SKILL_INSTALL_COMMAND,
  };
  const keyNote =
    `Create a key in Settings (${base}/settings) and export it as ${API_KEY_ENV}, ` +
    "or ask your agent to publish to your account: the skill signs you in with an emailed code.";
  return [
    {
      id: "codex",
      name: "Codex",
      install: skillStep,
      mcp: { note: "Or add kept as an MCP server.", code: `codex mcp add kept --url ${mcpUrl(base)}` },
      account: {
        note: keyNote,
        code: `codex mcp add kept --url ${mcpUrl(base)} --bearer-token-env-var ${API_KEY_ENV}`,
      },
      testPrompt: TEST_PROMPT,
    },
    {
      id: "claude-code",
      name: "Claude Code",
      install: skillStep,
      mcp: {
        note: "Or add kept as an MCP server.",
        code: `claude mcp add --transport http kept ${mcpUrl(base)}`,
      },
      account: {
        note: keyNote,
        code: `claude mcp add --transport http kept ${mcpUrl(base)} --header "Authorization: Bearer $${API_KEY_ENV}"`,
      },
      testPrompt: TEST_PROMPT,
    },
    {
      id: "cursor",
      name: "Cursor",
      install: skillStep,
      mcp: { note: "Or add kept to ~/.cursor/mcp.json.", code: cursorMcpJson(base, false) },
      account: { note: keyNote, code: cursorMcpJson(base, true) },
      testPrompt: TEST_PROMPT,
    },
    {
      id: "any",
      name: "Any agent",
      install: {
        note: "Install the skill into every agent on this machine. No npm needed; never uses sudo.",
        code: installCommand(base),
      },
      mcp: {
        note: "Any MCP client: a Streamable HTTP server, no sign-in.",
        code: mcpUrl(base),
      },
      account: { note: keyNote, code: `export ${API_KEY_ENV}=kpt_live_…` },
      testPrompt: agentPrompt(base),
    },
    {
      id: "http",
      name: "HTTP API",
      install: {
        note: "No install. POST the HTML; the answer has the live link and the claim link.",
        code:
          `curl -sS ${base}/api/publish -H 'Content-Type: application/json' ` +
          `-H 'X-Kept-Client: my-agent/api' -d '{"html": "<h1>Hello</h1>"}'`,
      },
      mcp: { note: "Or speak MCP over Streamable HTTP.", code: mcpUrl(base) },
      account: {
        note: `With a key, publish into your account: kept if a slot is free, else a draft.`,
        code:
          `curl -sS ${base}/api/v1/pages -H "Authorization: Bearer $${API_KEY_ENV}" ` +
          `-H 'Content-Type: application/json' -d '{"html": "<h1>Hello</h1>"}'`,
      },
      testPrompt: `Full reference: ${base}/llms.txt`,
    },
    {
      id: "claude-chat",
      name: "Claude chat",
      install: {
        note: "In Claude, open Settings → Connectors → Add custom connector, name it kept, and paste this URL. No sign-in.",
        code: mcpUrl(base),
      },
      mcp: { note: "The connector is kept's MCP server; nothing else to install.", code: null },
      account: {
        note: "Chat pages publish as drafts. Open the claim link Claude gives you to keep a page in your account.",
        code: null,
      },
      testPrompt: TEST_PROMPT,
    },
  ];
}

// --- The remix prompt (E10 D7, Q15) ----------------------------------------

/** Longest remix prompt, in characters — what `/remix/{slug}/{agent}` prefills and the "How it was made" page shows. */
export const REMIX_PROMPT_MAX = 4_000;

/**
 * The remix prompt (D7): what the Remix links prefill and the "How it was made"
 * page shows to select. `pageUrl` is data — on dev
 * it is a dev page — but the instructions link is always the production
 * `/agents`, never an override. `shownPrompt` is passed only when the owner
 * shows it (D8). Over `REMIX_PROMPT_MAX`, the shown prompt is cut with "…" so
 * the instructions after it always survive.
 */
export function remixPrompt({ pageUrl, shownPrompt }: { pageUrl: string; shownPrompt?: string }): string {
  const slug = new webGlobals.URL(pageUrl).hostname.split(".")[0]!;
  const head = `Make a page like ${pageUrl}.`;
  const tail = `Then publish it with kept (${KEPT_PROD_ORIGIN}/agents) and pass remix_of: "${slug}".`;
  const shown = shownPrompt?.trim();
  if (!shown) return `${head} ${tail}`;

  // The shown prompt sits on its own lines, so its end never runs into "Then".
  const lead = `${head}\n\nHere's the prompt that made it:\n\n`;
  const gap = "\n\n";
  const room = REMIX_PROMPT_MAX - lead.length - gap.length - tail.length;
  if (room <= 1) return `${head} ${tail}`;
  // Never cut between the halves of a surrogate pair (an emoji).
  const prompt =
    shown.length <= room ? shown : `${shown.slice(0, room - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
  return lead + prompt + gap + tail;
}

// --- Discovery files ---------------------------------------------------------

/** `/llms.txt` — what an agent reading the site needs to publish. */
export function llmsTxt(base: string): string {
  const free = freeLimits();
  return `# kept

> Free, permanent static hosting for humans and AI agents. Publish HTML without an account and get a live link and a claim link; the human keeps the page by opening the claim link.

## Publish (no account)

POST ${base}/api/publish with JSON {"html": "…"} — or {"files": [{"path": "index.html", "content": "…"}], "spa": false} for a site.
Send X-Kept-Client: {agent}/api so kept can count which agents use it.
The answer: {"live_url", "claim_url", "slug", "anonToken", "expires_in", "expires_at", "deduped"}. Show the human both links.
Replace: POST ${base}/api/anon/{anonToken}/replace with the same body. Delete: DELETE ${base}/api/anon/{anonToken}.
A draft serves for ${DRAFT_TTL_DAYS} days unless the human keeps it.
${BADGE_NOTE}

## Publish into an account (API key)

Authorization: Bearer kpt_live_… on ${base}/api/v1/pages (POST, GET) and ${base}/api/v1/pages/{slug} (GET, PUT, DELETE).
The answer: {"live_url", "studio_url", "slug", "kept", "expires_at"}. Kept if a slot is free (${free.keptPages} on a free account), else a draft.

## Errors

Non-2xx answers are {"error": "<code>", "message": "…", "retry_after_seconds"?}. 429 rate_limited: wait retry_after_seconds.
503 publishing_paused: kept has paused publishing; serving, deletes and keeps still work. Wait retry_after_seconds.

## Other ways in

- Skill: ${SKILL_INSTALL_COMMAND} (or ${installCommand(base)}); SKILL.md at ${base}/skill.md
- MCP (Streamable HTTP): ${mcpUrl(base)} — with a shell, send a site as a zip: create_upload, run its command, then publish_page with upload_id
- Setup per agent: ${base}/agents
- Limits: ${free.siteMb} MB and ${free.siteFiles} files per site, ${free.fileMb} MB per file
- Acceptable use: ${base}/legal/acceptable-use
`;
}

/** `/.well-known/skills/index.json` (Hermes): the skills this site offers. */
export function skillsIndex(base: string): {
  skills: { name: string; description: string; url: string }[];
} {
  return {
    skills: [
      {
        name: SKILL_NAME,
        description:
          "Publish HTML pages and static sites to kept and get a public link, with no account.",
        url: `${base}/skill.md`,
      },
    ],
  };
}

/**
 * The global skill folders `/install.sh` looks for (skills.sh's table): the
 * agent's home directory, and its skills directory under it unless `skills`
 * names another. Each is relative to `$HOME`; Codex is detected by its home
 * (honouring `$CODEX_HOME`) but reads user skills from `~/.agents/skills`
 * (developers.openai.com/codex/skills).
 */
const INSTALL_TARGETS = [
  { agent: "Claude Code", home: '"$HOME/.claude"' },
  { agent: "Codex", home: '"${CODEX_HOME:-$HOME/.codex}"', skills: '"$HOME/.agents/skills"' },
  { agent: "Cursor", home: '"$HOME/.cursor"' },
  { agent: "OpenCode", home: '"$HOME/.config/opencode"' },
  { agent: "Gemini CLI", home: '"$HOME/.gemini"' },
] as const satisfies readonly { agent: string; home: string; skills?: string }[];

/**
 * `/install.sh` — POSIX sh. Copies the skill into each detected agent's skills
 * folder and nothing else: no sudo, no shell profile, no MCP config (Q-PRD-2).
 * `source` is where `SKILL.md` and `scripts/publish.sh` are downloaded from.
 */
export function installScript(base: string, source: string = SKILL_SOURCE_URL): string {
  const targets = INSTALL_TARGETS.map((target) =>
    "skills" in target
      ? `install_into "${target.agent}" ${target.home} ${target.skills}`
      : `install_into "${target.agent}" ${target.home}`,
  ).join("\n");
  return `#!/bin/sh
# kept skill installer — ${base}/agents
# Copies the kept skill into the skills folder of every coding agent found in
# your home directory. Never uses sudo, never edits shell profiles or MCP configs.
set -eu

SOURCE="${source}"
installed=0

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -q "$1" -O "$2"
  else
    echo "kept: curl or wget is required." >&2
    exit 1
  fi
}

install_into() {
  agent="$1"
  home="$2"
  [ -d "$home" ] || return 0
  dir="\${3:-$home/skills}/${SKILL_NAME}"
  mkdir -p "$dir/scripts"
  download "$SOURCE/SKILL.md" "$dir/SKILL.md"
  download "$SOURCE/scripts/publish.sh" "$dir/scripts/publish.sh"
  chmod 755 "$dir/scripts/publish.sh"
  echo "kept: installed the skill for $agent in $dir"
  installed=$((installed + 1))
}

${targets}

if [ "$installed" -eq 0 ]; then
  echo "kept: no supported agent found in $HOME."
  echo "Install the skill with: ${SKILL_INSTALL_COMMAND}"
  exit 0
fi

echo "kept: done. Ask your agent to publish something with kept."
`;
}
