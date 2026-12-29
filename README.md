# KodeBots

**English** · [Español](README.es.md) · [Português](README.pt-BR.md)

An office of bots for one-person companies. You are the owner, the bots are the team: each one has a job, rules, connections and a folder of its own. You ask, they work where you can see them, and you check the result.

KodeBots is a local web page that talks to the **Claude Code already installed and signed in on your computer**. It never signs in for you, never stores your account and never modifies Claude Code: it only runs it in headless mode (`claude -p`) with the permissions you chose.

Open source, free, MIT license. Your data stays on your computer. The interface comes in English (default), Spanish and Brazilian Portuguese: switch in **Settings → KodeBots language** or on the first step of the guide.

**[⬇ Download KodeBots](https://github.com/YellowKode-Academy/KodeBots/releases/latest)** for Windows, Mac or Linux. One file, and you do not install Node.js. [How to install](#install).

**[Visit the site](https://yellowkode-academy.github.io/KodeBots/)**: meet the bots, watch the films, play the game and take a wallpaper.

https://github.com/user-attachments/assets/ace76127-c369-4e96-a1f3-4b74e91613be

**Made of Code**, a 91-second film with the four starter bots, with sound. The picture is 3D drawn by code that Claude Code wrote; the music was generated.

And this is KodeBots doing real work:

https://github.com/user-attachments/assets/e3336818-af4b-4718-bc28-f61d5616abd8

The demo has 73 seconds, with sound and narration in English. If this video does not show above, [open the video file](docs/media/kodebots-demo.mp4).

The tasks in the video are real: each one ran on a real Claude Code, and the label on screen says how much each wait was sped up. A bot builds a small browser game, the coordinator splits a product launch between two bots, a weekly report comes out of the notes, a bot records a narrated video with the voice of the Local studio, and the owner answers the access requests. The company, Aurora Bakery, is made up, and so are its numbers; the narrator is a generated voice, the music and the sound effects were generated too, and the three pictures the bot turns into a video were drawn for the demo.

<p align="center"><img src="docs/media/kodebots-team.gif" alt="The coordinator hands the work to two bots, and each one starts working at its desk" width="720"></p>

| | |
|---|---|
| <img src="docs/screenshots/office.webp" alt="The office, with a bot answering"><br>**Office.** You ask, the bot works where you can see it, and the answer stays in the activity list. | <img src="docs/screenshots/approval.webp" alt="A bot asking the owner for access"><br>**You decide.** A bot that needs a new access stops and asks. Approve or deny. |
| <img src="docs/screenshots/notebook.webp" alt="A weekly report written by a bot, in the notebook"><br>**Notebook.** The company notes, in Markdown. The bots read and write there, and so do you. | <img src="docs/screenshots/routines.webp" alt="Four routines with their schedules"><br>**Routines.** Work that repeats by itself, at the time you chose. |
| <img src="docs/screenshots/bots.webp" alt="The four starter bots"><br>**Bots.** Each one with a job, instructions, connections and a folder of its own. | <img src="docs/screenshots/connections.webp" alt="The connections screen with the Local studio"><br>**Connections.** The tools your company already uses, and a studio for voice and video on your computer. |

## Install

Download the file for your system from the [latest version](https://github.com/YellowKode-Academy/KodeBots/releases/latest). It comes with everything KodeBots needs to open: you do not install Node.js.

| System | File | What to do |
|---|---|---|
| Windows 10 or 11 | `KodeBots-Setup-…exe` | Open it. It installs for your user only, asks for no administrator password, and puts the KodeBots icon on the Desktop and in the Start menu. |
| Mac with Apple chip (M1 or newer) | `KodeBots-…-macos-arm64.zip` | Open the zip and drag KodeBots to Applications. |
| Linux (64-bit Intel or AMD) | `kodebots-…-linux-x64.tar.gz` | Unpack it and run `./kodebots/install.sh`. KodeBots goes to the applications menu. |

Before the first task, install [Claude Code](https://code.claude.com/docs/en/setup) and sign in to your account in it. KodeBots never signs in for you: it uses the Claude Code that is on your computer.

Good to know:

- **The warning when you open it.** The files are not signed yet, so the system does not know who made them. On Windows a blue box says "Windows protected your PC": click **More info** and then **Run anyway**. On a Mac the system says it cannot check the app: open **System Settings → Privacy & Security** and click **Open Anyway**. To be sure the file is the one published here, compare it with the `SHA256SUMS` file of the same version.
- **If Windows blocks it with no "Run anyway".** Some Windows 11 computers have Smart App Control turned on, which stops unsigned installers and offers no way around. Try the version with nothing to install, further down; we have not been able to confirm it on such a computer yet.
- **Opening and closing it.** The icon opens KodeBots in the background and shows its window; clicking the icon again shows the window again. KodeBots keeps running after you close that window. To turn it off, click **Close** at the bottom of the side menu, or open **Settings → Computer → Close KodeBots**.
- **Your data stays.** Bots, notes and history live in the `.kodebots` folder of your user folder. Installing a new version over the old one, or removing KodeBots, does not touch it.
- **New versions.** KodeBots does not update by itself. Download the new file and install it over the old one.
- **What is inside.** KodeBots and the official [Node.js](https://nodejs.org/), unchanged, which is what runs it. Connections from the catalog that start with `npx` still need Node.js installed on the computer.
- **Mac and Linux.** These two packages are built and started by an automated test on each system, but nobody has tried them on a real desktop yet. If something goes wrong, [tell us](https://github.com/YellowKode-Academy/KodeBots/issues).

Windows also has a version with nothing to install: unpack `KodeBots-…-windows-x64.zip` anywhere and open `KodeBots.cmd`.

## What you need installed

| Program | What for | Without it |
|---|---|---|
| [Node.js 20 or newer](https://nodejs.org/) | runs KodeBots from the source code, and the local connections that start with `npx` | from the source, KodeBots does not open. The [installed app](#install) brings its own |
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

## How to run from the source code

For people who want to change KodeBots or follow its development. To just use it, see [Install](#install).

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
- **Ready teams**: in Bots, pick a whole team for your kind of business: consórcios (the Brazilian group-purchase plan), a local shop, an accounting office, a marketing agency, a clinic or a real-estate agency. Each one brings a coordinator, the specialists, their proofs and suggested routines. You read every instruction before anything is created, the bots start with no connections and the default autonomy, and the routines arrive turned off. The box that makes the team's coordinator the coordinator of your company starts ticked only for a team of the gallery, and only when your company has no coordinator or still has the starter Maestro with its instructions as they came; in every other case, and always for a team from a file, it starts unticked, and the screen says what each choice means. Export a team saves your own bots to one file, and Import a team from a file brings in a team somebody sent you, by the same rules.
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
- **Approve from your phone**: turn it on in Settings → Computer, point the phone camera at the code and answer what the bots ask from the phone, on the same Wi-Fi network. A request also survives closing and reopening the page. With tasks from the phone turned on, a request for a new access is answered at the computer only (see "Tasks from your phone").
- **Trash**: whatever you or a bot deletes goes to the trash; Settings → Trash puts bots, projects, notes, tasks, conversations, connections and routines back.
- **Notifications**: new Claude Code version, tasks waiting for you, limit almost reached, missing programs.

## A game for the coffee break

**Delegate!** is a small game with the four starter bots. Work keeps coming out of the inbox that never empties, straight towards your desk: call the bot that matches each job (Lupa for research, Byte for code, Tinta for writing) before it lands on your pile. Spreadsheets take several calls, the Deadline closes each day, and when Maestro is charged he hands out the next six jobs in one go. Deliver Monday to Friday and the week is yours. One game takes about three minutes.

- **Where**: the 🎮 button beside "Watch demo" in the Office. It opens in another window, runs entirely in your browser and uses nothing from your plan.
- **Controls**: tap or click the bots. On a keyboard, `←` `↓` `→` (or `1` `2` `3`) call Lupa, Byte and Tinta, `space` calls Maestro, `P` pauses, `M` turns the sound off and `L` changes the language. While the game is paused the work is hidden, and it starts moving a moment before the bots answer again.
- **On the web**: `npm run build:game` writes the game to `dist/game`, a folder of plain files (about 100 KB) that works on any web host, under any address. It has to be opened from a web address: a browser does not run it from a file on the disk. It makes no request to anywhere and keeps only your best score and the sound choice, on your device. The license of its typeface travels in the folder, and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) names what KodeBots ships that is not its own.

## How it spends less and gets more right

- **Small task, small model**: with the "Automatic, economical" model, simple rules (no AI call) send each task to Haiku, Sonnet or Opus.
- **Memory by keyword search (BM25)**: before a new task, the most relevant passages of the company's notes go into the request. It runs locally and costs no tokens. Settings has a test that measures Recall@K, MRR and Precision@K.
- **Search by meaning (optional)**: with Ollama installed, click Prepare in Settings → Model and company to download a small model (about 620 MB, once). From then on a note is found even when it shares no word with the question, and both searches are combined. It runs on your computer and costs no tokens.
- **Checker (LLM as a judge)**: when a board task ends, a rule in code confirms the requested file exists and the small model compares the request with the delivery, reading the saved files. With "Approve on its own" turned on, what the checker approves goes straight to Done and you only look at what it flagged.
- **Fallback model**: if the chosen model is overloaded, the task continues on another one.
- **Trace**: every run records model, tokens, equivalent cost, time, failure and tools used.
- **Human approval and least privilege**: each bot only has the connections you ticked; denied actions become an access request.

## Tasks from your phone

From the sofa, on your phone: ask a bot for something ("do the weekly report") and read the answer there.

- **No server in between.** The phone talks straight to your computer over your Wi-Fi network. Nothing goes through the internet, there is no account to create and no server to rent. Away from home it does not work yet.
- **Two switches, both in Settings → Computer.** First "Approve on the phone", which gives the address and the code to point the camera at. Then "Ask the bots for tasks on the phone", which stays off until you turn it on. The phone cannot turn it on, and turning approval off turns it off too.
- **The phone only asks; the computer does the work.** KodeBots has to be open on the computer. The task runs like one typed there: the same bot, the same permissions, the same daily limit. What you write on the phone reaches the bot as plain text: a line that would run a command or a skill at the computer is only words there.
- **What the phone can do**: see the bots, send a task of up to 2,000 characters, follow the tasks it sent and read the answers. The page has no way of opening your notes, files, history, connections or settings. A bot asked from the phone, though, works with what that bot can reach on the computer, and its answer can bring that to the phone: a bot that reads your notes can quote them in what it answers.
- **Limits**: 5 tasks waiting at a time and 12 per hour. A task that nobody picked up in 12 hours is not started later by surprise.
- **Who can use it**: anyone who has the address of the page and is on your network can ask the bots for work, and answer a bot's question for a person. Keep the address to yourself; if someone saw it, create a new address in the same panel (the page open on the old address says so and stops).
- **A new access is given at the computer only.** While "Ask the bots for tasks on the phone" is on, no request for a new access shows up on the phone or can be answered there, whatever task raised it, a task typed at the computer included: the phone only says how many of them wait at the computer. So whoever holds the address can ask for work, but cannot be the one who lets a bot reach something new. A bot's question for a person (a login, a code, a decision) is still answered on the phone. With tasks from the phone off, approving on the phone works as it always did. At the computer, the card of a request raised by a task from the phone says so and shows what was asked on the phone.

## Where the data lives

Everything is in `~/.kodebots` (change it with the `KODEBOTS_HOME` variable): bots, conversations, projects, company notes as plain Markdown files, usage records and trash. Nothing is sent to KodeBots servers, because there are none. The only outside call KodeBots makes on its own is asking the public npm registry for the latest Claude Code version. The models of the Local studio and of the search by meaning are downloaded only when you click Prepare.

The credentials of the connections (tokens, keys) are stored encrypted (AES-256-GCM). On Windows the key is protected by your Windows account, so the file is useless on another account or computer; on macOS and Linux the key is a file only your user can read. No bot can read the key, and a credential that shows up in what a bot says is hidden before it reaches the screen, the history or the log.

## Known limits

- Tested mostly on Windows 11.
- Connections that need a browser sign-in (OAuth) rely on the sign-in done by Claude Code itself.
- Claude Code's command isolation (sandbox) does not exist on native Windows.
- On macOS and Linux the key of the credential vault is a file only your user can read; the system keychain is not used yet.
- Approving and asking for tasks from the phone work inside your network only, over plain http: use them on a network you trust.
- The rules that keep a bot away from files it must not touch are checks on each command. Without a sandbox they reduce the risk, they do not remove it.
- The installer was tried by a person on Windows 11 only. The macOS and Linux packages are built and started by an automated test on each system and still need people to try them on a real desktop.
- The installers are not signed, so Windows and macOS warn before opening them, and there is no automatic update.
- The guided goals deliver scripts, copy, plans and prototypes. Producing the actual video or audio file depends on a connected tool.

## Contributing

Read [CLAUDE.md](CLAUDE.md): it explains the purpose, the architecture and the rules of the project, for people and for Claude Code. The skills in [.claude/skills](.claude/skills) show how to test and how to add a connection. New on-screen text goes in as `t('texto em português')` with its translation under `src/locales`; `npm run i18n` lists what still has no translation (that script needs Node.js 22.6 or newer). `npm test` runs the automated suite, which uses a fake Claude Code and a temporary data folder, so it spends no tokens and never touches your data. To add a team to the gallery, read [teams/README.md](teams/README.md): a team is a folder with one file per language, and the suite checks it.
