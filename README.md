# KodeBots

**English** · [Español](README.es.md) · [Português](README.pt-BR.md)

An office of bots for one-person companies. You are the owner, the bots are the team: each one has a job, rules, connections and a folder of its own. You ask, they work where you can see them, and you check the result.

KodeBots is a local web page that talks to the **Claude Code already installed and signed in on your computer**. It never signs in for you, never stores your account and never modifies Claude Code: it only runs it in headless mode (`claude -p`) with the permissions you chose.

Open source, free, MIT license. Your data stays on your computer. The interface comes in English (default), Spanish and Brazilian Portuguese: switch in **Settings → KodeBots language** or on the first step of the guide.

<p align="center">
  <a href="docs/media/kodebots-demo.mp4"><img src="docs/media/kodebots-demo-poster.jpg" alt="KodeBots demo video: the owner of a small bakery hands real work to a team of bots" width="820"></a>
</p>

**[▶ Watch the demo](docs/media/kodebots-demo.mp4)** (73 seconds, with sound, narration in English).

The tasks in the video are real: each one ran on a real Claude Code, and the label on screen says how much each wait was sped up. A bot builds a small browser game, the coordinator splits a product launch between two bots, a weekly report comes out of the notes, a bot records a narrated video with the voice of the Local studio, and the owner answers the access requests. The company, Aurora Bakery, is made up, and so are its numbers; the narrator is a generated voice, the music and the sound effects were generated too, and the three pictures the bot turns into a video were drawn for the demo.

<p align="center"><img src="docs/media/kodebots-team.gif" alt="The coordinator hands the work to two bots, and each one starts working at its desk" width="720"></p>

| | |
|---|---|
| <img src="docs/screenshots/office.webp" alt="The office, with a bot answering"><br>**Office.** You ask, the bot works where you can see it, and the answer stays in the activity list. | <img src="docs/screenshots/approval.webp" alt="A bot asking the owner for access"><br>**You decide.** A bot that needs a new access stops and asks. Approve or deny. |
| <img src="docs/screenshots/notebook.webp" alt="A weekly report written by a bot, in the notebook"><br>**Notebook.** The company notes, in Markdown. The bots read and write there, and so do you. | <img src="docs/screenshots/routines.webp" alt="Four routines with their schedules"><br>**Routines.** Work that repeats by itself, at the time you chose. |
| <img src="docs/screenshots/bots.webp" alt="The four starter bots"><br>**Bots.** Each one with a job, instructions, connections and a folder of its own. | <img src="docs/screenshots/connections.webp" alt="The connections screen with the Local studio"><br>**Connections.** The tools your company already uses, and a studio for voice and video on your computer. |

## What you need installed

| Program | What for | Without it |
|---|---|---|
| [Node.js 20 or newer](https://nodejs.org/) | runs KodeBots and the local connections | KodeBots does not open |
| [Claude Code](https://code.claude.com/docs/en/setup), signed in to your account | it is what carries out the bots' tasks | KodeBots opens, but no bot works |

Optional. KodeBots works without them and shows in **Settings → Computer** what is missing and what stops working:

| Program | What for |
|---|---|
| [Git](https://git-scm.com/downloads) | keeping versions of the bots' work |
| [uv](https://docs.astral.sh/uv/getting-started/installation/) | the voice and the transcription of the Local studio, and connections written in Python |
| [pnpm](https://pnpm.io/installation) | code projects reuse dependencies instead of downloading them again |
| [FFmpeg](https://ffmpeg.org/download.html) | the video of the Local studio (joining images and narration) |
| [Ollama](https://ollama.com/download) | the image reading of the Local studio and the search by meaning in the notes, both done only on your computer |

### Local studio

KodeBots ships with its own connection for voice (Kokoro), transcription (Whisper), image reading (a small vision model in Ollama) and video (FFmpeg). Everything runs on your computer: no account, nothing to pay, nothing sent out. Open **Connections → Local studio**, click **Prepare** next to what you want (the voice downloads about 400 MB, the transcription about 590 MB and the image model about 3.4 GB, once) and then **Make it available to the bots**. In a task, type `@estudio` to ask for a narration, a transcription, an image description or a video.

If you prefer nothing to install, the **ElevenLabs** connection from the catalog does voice narration in their cloud.

## How to run

```bash
git clone https://github.com/YellowKode-Academy/KodeBots.git
cd KodeBots
npm install
npm run dev
```

Open http://127.0.0.1:5179. On the first run KodeBots creates four bots (Maestro, who coordinates, Lupa, Tinta and Byte), a pack of business skills, and shows a two-minute guide through the screens.

To use it as an app, without the development tools:

```bash
npm run build:app   # once, and again after each update
npm start           # opens KodeBots in a window of its own
npm run shortcut    # optional: puts a KodeBots icon on your Desktop
```

`npm start` uses Edge or Chrome for the window when one of them is installed, and your usual browser otherwise. The icon goes to the Desktop on Windows and macOS and to the applications menu on Linux.

Keep Claude Code up to date (`claude update`). Old versions do not accept the newest models; the KodeBots notification bell tells you when a new version is out.

## What it does

- **Office**: the bots appear working, thinking, talking to each other and asking for help.
- **Start from a goal**: pick what you want (short video, campaign, app, proposal, customer-pain research, your business week, a hard decision, tidying up a mess), answer a few questions and the bots follow a step-by-step plan.
- **Bots**: create a bot by describing what it should do; Claude Code proposes the personality, the rules and the helpers.
- **Share a bot**: Export saves a bot to a file with its instructions, helpers and proofs; Import a bot shows the instructions for you to read before it joins. Memory, conversations, permissions, connections and credentials never go in the file, and an imported bot starts with no connections and the default autonomy.
- **Coordinator**: one bot receives the request and splits the work among the others, in parallel.
- **Clones**: a bot can split into copies for one task; what the copies learn goes through an adversarial reviewer before it becomes memory.
- **Routines**: work that repeats by itself. Choose the bot, what it does and when (every day, Monday to Friday, once a week, once a month); the result stays in History like any task. Routines run while KodeBots is open on the computer, and one missed while it was closed can be done once when it opens.
- **Projects**: proposal, task board (kanban) with due dates, "Do in order" to run the steps one after the other, and the deliverables.
- **Notebook**: the company's notes as plain Markdown files, with `[[links between notes]]`, search and side-by-side editing. When a bot or another program changes an open note, it updates on screen.
- **Connections**: a catalog of official MCP servers, with permission per tool.
- **Permissions and automations**: each tool set to Automatic, Allowed or Blocked; ready-made automations (hooks) that block dangerous commands, protect files, make backups and keep a log.
- **Skills**: the company's recipes and the ones from your Claude Code profile, called with `/` in the task field.
- **Usage and cost**: how much each bot and each model spent, daily limit, limit per bot and a ceiling per task.
- **Proofs**: for each bot, a few example requests and what a good answer must have. Run them before and after changing the bot's instructions to see whether it got better or worse.
- **Approve from your phone**: turn it on in Settings → Computer, point the phone camera at the code and answer what the bots ask from the phone, on the same Wi-Fi network. A request also survives closing and reopening the page.
- **Trash**: whatever you or a bot deletes goes to the trash; Settings → Trash puts bots, projects, notes, tasks, conversations, connections and routines back.
- **Notifications**: new Claude Code version, tasks waiting for you, limit almost reached, missing programs.

## How it spends less and gets more right

- **Small task, small model**: with the "Automatic, economical" model, simple rules (no AI call) send each task to Haiku, Sonnet or Opus.
- **Memory by keyword search (BM25)**: before a new task, the most relevant passages of the company's notes go into the request. It runs locally and costs no tokens. Settings has a test that measures Recall@K, MRR and Precision@K.
- **Search by meaning (optional)**: with Ollama installed, click Prepare in Settings → Model and company to download a small model (about 620 MB, once). From then on a note is found even when it shares no word with the question, and both searches are combined. It runs on your computer and costs no tokens.
- **Checker (LLM as a judge)**: when a board task ends, a rule in code confirms the requested file exists and the small model compares the request with the delivery, reading the saved files. With "Approve on its own" turned on, what the checker approves goes straight to Done and you only look at what it flagged.
- **Fallback model**: if the chosen model is overloaded, the task continues on another one.
- **Trace**: every run records model, tokens, equivalent cost, time, failure and tools used.
- **Human approval and least privilege**: each bot only has the connections you ticked; denied actions become an access request.

## Where the data lives

Everything is in `~/.kodebots` (change it with the `KODEBOTS_HOME` variable): bots, conversations, projects, company notes as plain Markdown files, usage records and trash. Nothing is sent to KodeBots servers, because there are none. The only outside call KodeBots makes on its own is asking the public npm registry for the latest Claude Code version. The models of the Local studio and of the search by meaning are downloaded only when you click Prepare.

The credentials of the connections (tokens, keys) are stored encrypted (AES-256-GCM). On Windows the key is protected by your Windows account, so the file is useless on another account or computer; on macOS and Linux the key is a file only your user can read. No bot can read the key, and a credential that shows up in what a bot says is hidden before it reaches the screen, the history or the log.

## Known limits

- Tested mostly on Windows 11.
- Connections that need a browser sign-in (OAuth) rely on the sign-in done by Claude Code itself.
- Claude Code's command isolation (sandbox) does not exist on native Windows.
- On macOS and Linux the key of the credential vault is a file only your user can read; the system keychain is not used yet.
- Approving from the phone works inside your network, over plain http: use it on a network you trust.
- The rules that keep a bot away from files it must not touch are checks on each command. Without a sandbox they reduce the risk, they do not remove it.
- The app (`npm start`) and the icon were tried on Windows; the macOS and Linux forms follow each system's documented format and still need people to try them.
- The guided goals deliver scripts, copy, plans and prototypes. Producing the actual video or audio file depends on a connected tool.

## Contributing

Read [CLAUDE.md](CLAUDE.md): it explains the purpose, the architecture and the rules of the project, for people and for Claude Code. The skills in [.claude/skills](.claude/skills) show how to test and how to add a connection. New on-screen text goes in as `t('texto em português')` with its translation under `src/locales`; `npm run i18n` lists what still has no translation (that script needs Node.js 22.6 or newer). `npm test` runs the automated suite, which uses a fake Claude Code and a temporary data folder, so it spends no tokens and never touches your data.
