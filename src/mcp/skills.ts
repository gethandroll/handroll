import { SkillsExtension, memorySkillFiles } from '@modelcontextprotocol/server/ext/skills';
import { env as workerEnv } from 'cloudflare:workers';
import aiSource from '../../client/guide/ai.md?raw';
import browserSource from '../../client/guide/browser.md?raw';
import connectorsSource from '../../client/guide/connectors.md?raw';
import coreSource from '../../client/guide/core.md?raw';
import designSource from '../../client/guide/design.md?raw';
import expoSource from '../../client/guide/expo.md?raw';
import gamesSource from '../../client/guide/games.md?raw';
import gitSource from '../../client/guide/git.md?raw';
import scriptsSource from '../../client/guide/scripts.md?raw';
import { GUIDE_SKILL } from './instructions';
import { appHost } from '../host';

// The authoring guide, a file per part in client/guide/, served two ways:
//
// - as the skill "build-a-handroll-app" (Skills over MCP), for clients that load skills: SKILL.md holds the core, and
//   the parts an app may never need are supporting files the client reads only when the work calls for them;
// - as the tool read_guide, for every other client: the same core, and the same parts by name.
//
// Each file is served whole, so each part is written, reviewed and measured on its own.

const env = workerEnv as Env;

/** The parts of the guide that are read on demand: each one's file and what it is for. */
const PARTS = {
  design: {
    source: designSource,
    about:
      "how the screens look, read and move on a phone: layout, type, colour, surfaces and icons, motion, words, touch and fields, and the checks before publishing. Read it before writing an app's pages.",
  },
  scripts: {
    source: scriptsSource,
    about:
      "an app's server-side `script.js`, which runs on a schedule or when records change: the file, `ctx`, grants, limits, testing, and a worked example. Read it before writing a script.",
  },
  ai: { source: aiSource, about: 'a script asking an AI model with `ctx.ai.run`. Read it before a script uses AI.' },
  connectors: {
    source: connectorsSource,
    about: 'a script reaching another service with `fetch`, and the keys and connections the user saves for it. Read it before writing a fetch.',
  },
  git: {
    source: gitSource,
    about: 'working on an app with git (clone, push, `git_sync`) instead of sending files, for an agent with a shell. Read it before the first clone.',
  },
  browser: {
    source: browserSource,
    about:
      "libraries and the phone's features: charts, maps, scanning, PDF, sound, video, 3D, WebAssembly, WebGPU, camera and sensors; what is tested here and what is refused. Read it before adding a library or promising one of these.",
  },
  games: {
    source: gamesSource,
    about: 'a game: agreeing it with the user, what it cannot be, the loop, drawing, touch, sound, and testing play. Read it before proposing one.',
  },
  expo: {
    source: expoSource,
    about:
      'an app built with Expo, for a user who already has an Expo project or wants iOS and Android builds from the same code; it needs a shell. Read it before choosing Expo.',
  },
} as const;

export type GuideSection = keyof typeof PARTS;

/**
 * The most bytes each file of the guide may hold. The core is read by every agent before it proposes an app, and each
 * part whole when the work calls for it, so every byte costs context. A budget is raised only in a change of its own.
 */
export const GUIDE_BUDGET: Record<'core' | GuideSection, number> = {
  core: 24_000,
  design: 10_000,
  scripts: 14_000,
  ai: 4_000,
  connectors: 8_000,
  git: 5_000,
  browser: 7_000,
  games: 7_500,
  expo: 2_500,
};
export const GUIDE_SECTIONS = Object.keys(PARTS) as [GuideSection, ...GuideSection[]];

/**
 * The parts for an agent offered the git tools: both work in a clone. An agent connected through ChatGPT is not offered
 * them, so its guide leaves these parts out.
 */
const GIT_PARTS: GuideSection[] = ['git', 'expo'];
export const CHATGPT_SECTIONS = GUIDE_SECTIONS.filter((section) => !GIT_PARTS.includes(section)) as [GuideSection, ...GuideSection[]];

const ABOUT =
  "Build, change and publish an app on Handroll, the user's personal app platform: how to decide an app with the user, the work an agent keeps doing with its records, the files an app is made of, the data client, the component library, designing the screens, the preview cycle, server-side scripts and good practice. Use it before proposing, writing or changing any Handroll app.";

// The guide names this Handroll's own app hosts, whatever domain it runs on.
const hosts = (markdown: string) =>
  markdown
    .replaceAll('{{APP_HOST}}', appHost(env, '<slug>', '<username>'))
    .replaceAll('{{PREVIEW_HOST}}', appHost(env, '<slug>', '<username>', true))
    .trim();

/** The core, ending with the list of parts. `pointer` says how to get one: a tool call, or a file of the skill. */
const core = (pointer: (section: GuideSection) => string, sections: GuideSection[]) =>
  [
    hosts(coreSource),
    '',
    '## More, when the app needs it',
    '',
    'These parts of the guide are kept apart, so that you read one only when the work calls for it.',
    '',
    ...sections.map((section) => `- **${section}** (${pointer(section)}): ${PARTS[section].about}`),
  ].join('\n');

const parts = Object.fromEntries(GUIDE_SECTIONS.map((section) => [section, hosts(PARTS[section].source)])) as Record<GuideSection, string>;
// `git` is false for an agent connected through ChatGPT, which is offered neither the git tools nor their parts.
const sectionsFor = (git: boolean) => (git ? GUIDE_SECTIONS : CHATGPT_SECTIONS);
const toolCore = (git: boolean) => core((section) => `call \`read_guide\` with section "${section}"`, sectionsFor(git));
const skillCore = (git: boolean) => core((section) => `read \`references/${section}.md\``, sectionsFor(git));

/** What read_guide returns: the core, or one part in full. */
export const guideSection = (section?: GuideSection, git = true) => (section ? parts[section] : toolCore(git));

/** The skill's files, by path under the skill's folder. */
export const skillFiles = (git = true): Record<string, string> => ({
  'SKILL.md': `---\nname: ${GUIDE_SKILL}\ndescription: ${JSON.stringify(ABOUT)}\n---\n\n${skillCore(git)}\n`,
  ...Object.fromEntries(sectionsFor(git).map((section) => [`references/${section}.md`, `${parts[section]}\n`])),
});

const catalogs = new Map<boolean, Promise<SkillsExtension>>();

/**
 * The skills this server publishes, built once per isolate for each of the two guides. They change only with a deploy,
 * so a client may keep them for an hour; not in a shared cache, since which guide a connection gets depends on its agent.
 */
export const skills = (git = true) => {
  let catalog = catalogs.get(git);
  if (!catalog) {
    catalog = SkillsExtension.load(
      memorySkillFiles(Object.fromEntries(Object.entries(skillFiles(git)).map(([path, text]) => [`${GUIDE_SKILL}/${path}`, text]))),
      { cacheHint: { ttlMs: 3_600_000, cacheScope: 'private' }, strict: true },
    );
    catalogs.set(git, catalog);
  }
  return catalog;
};
