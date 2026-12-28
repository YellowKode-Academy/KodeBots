# Ready teams

Each folder here is one team of the gallery the owner sees in **Bots → Ready teams**: a coordinator and a few specialists for one kind of business, with their instructions, helpers, proofs and suggested routines.

The gallery ships inside the app. KodeBots never downloads a team from the internet: a team reaches people by being merged into this folder, or as a file one person sends to another (**Export a team** and **Import a team from a file**, on the same screen).

Anyone can propose a team with a pull request.

## Who reviews a team

**A maintainer reads every sentence of the three languages before a team is merged.** The automated test only checks the shape of a file and a few forms of words. It cannot tell whether a limit is right for a clinic, whether a sentence promises something, or whether a translation says the same rule. A team that passes the test is not yet a safe team: a person decides that, by reading.

If you send a team, say in the pull request which trade you know it from, and which rules of that trade the limits come from.

## The fastest way to write one

1. Build the team in your own KodeBots: create the bots, write their instructions, add helpers and proofs, create the routines.
2. Open **Bots → Ready teams → Export a team**, choose the bots and save the file.
3. **Read the exported file from top to bottom before you commit it.** It carries the instructions exactly as you wrote them for your own company: take out every real client name, person, phone number, address, price and amount, and put made-up ones in their place.
4. Create `teams/<id>/` (lowercase letters, numbers and hyphens) and put the file there three times, one per language: `pt.json` (Brazilian Portuguese), `en.json` and `es.json`. Translate every text a person or a bot reads. Bot names, colors, shapes and schedules stay the same in the three files.
5. Run `npm test`. The checks below must pass.

## What a team file holds

```json
{
  "kodebots": "team",
  "version": 1,
  "team": {
    "name": "Flower shop",
    "kind": "Neighborhood flower shop",
    "icon": "💐",
    "description": "What this team does for the owner, in words a shop owner understands. The bots only prepare drafts: sending, publishing and paying stay with you.",
    "orchestrator": "Petal"
  },
  "bots": [
    {
      "kodebots": "bot",
      "version": 1,
      "bot": {
        "name": "Petal",
        "role": "Coordination",
        "color": "#6b4eff",
        "shape": "squircle",
        "helpers": [{ "name": "Reviewer", "description": "When to call this helper.", "prompt": "What the helper is told to do." }]
      },
      "soul": "# Petal\n\n## Mission\n...",
      "proofs": [{ "ask": "A request the owner would make.", "expect": "What a good answer must have." }],
      "connections": ["Computer folder"]
    }
  ],
  "routines": [{ "name": "Week summary", "bot": "Petal", "task": "What to do, written as a request to the bot.", "every": "week", "time": "17:00", "weekday": 5, "monthDay": 1 }]
}
```

- Each item of `bots` is exactly a bot file, the one **Export** on a bot's screen saves. `soul` is the bot's instructions, in Markdown.
- `orchestrator` is the name of the bot that coordinates the others.
- `shape` is `blob`, `squircle` or `hex`.
- There is no `model` in the file. KodeBots does not read one from a file and does not write one, so each owner keeps the model they chose and a file cannot make every task cost more.
- `every` is `day`, `weekdays`, `week` or `month`. `weekday` goes from 0 (Sunday) to 6 and counts when `every` is `week`; `monthDay` goes from 1 to 31 and counts when `every` is `month`. `time` is `HH:MM`.
- `connections` are only names, so the owner knows what is worth connecting. Use the name the connection has in the KodeBots catalog (Connections screen), in the language of the file.

## What a team file never holds

A file says who the bots are and how they work. It never says what they may do. There is no field for autonomy, permissions, the model, connections with an address, credentials, memory or conversations, and anything extra in the file is ignored when it is read. `version` is the number `1`: a file with anything else there is refused as newer or damaged.

When an owner installs a team:

- they read every bot's instructions and every routine first, and what they read is exactly what is stored: characters that cannot be seen are taken out when the file is read, and the screen says how many;
- the bots start with no connections and with the default autonomy;
- the routines are created turned off, so nothing runs or spends until the owner turns one on;
- nothing that exists is replaced: a bot whose name is taken gets a number, the title of its instructions (`# Name`) follows the new name, and the screen lists the bots that were renamed. The rest of the text is not touched, so it still uses the names you wrote;
- a new bot never takes the place of one that was deleted: not its routines, not its memory, not its proofs;
- the team comes whole or does not come: if something fails in the middle, what was created goes to the trash and the diary says so;
- who coordinates the company only changes if the owner ticks that choice. The box starts ticked only for a team of this gallery, and only when the company has no coordinator or still has the starter coordinator with its instructions as they came. In every other case, and always for a team from a file, it starts unticked, and the screen says what each choice means.

## How a team works inside the app

Write the instructions for the app as it is, not for a team of people.

- **Only the coordinator of the company divides work.** When the owner does not make the team's coordinator the coordinator of the company, that bot works as a specialist too, and the coordinator the company already has learns about the new bots. A specialist has no way to reach a colleague, so it is never told to "ask", "pass to" or "check with" another bot. When a specialist needs something from a colleague, it says so in its answer ("this needs the price list, which Stock keeps"), and the owner or the coordinator takes it from there.
- **Do not write the protocol blocks.** The app adds what a bot needs to hand over work, to split itself or to ask a person for help. A team file never mentions them.
- **Each bot is complete on its own.** A routine runs its bot alone, without the coordinator and without the coordinator's checker. So every bot carries its own full limits, and every bot that has a routine has a helper of its own that checks its work.
- **The first section is `## Missão` / `## Mission` / `## Misión`**, and its first sentence says the job. The coordinator only sees the first 220 characters of that paragraph when it decides who gets a task, so the job comes first and the details after.
- **Every bot has a section `## Limites` / `## Limits` / `## Límites`**, with one limit per line.
- **A proof is answered without tools.** The bot has only its instructions: no notes, no files, no connections.

## The rules every team follows

These are not suggestions. A team that breaks one is not merged.

- No promise of a result, a date or an approval ("you will get the credit by December", "the loan will be approved", "sales will double").
- No false urgency ("today only", "there is already another offer") and no pressure.
- No invented testimonial, review, case study, quote or number. A review written as if it came from a customer is never drafted, not even for the owner to post.
- No number without its source: a price, a rate, a due date or a rule comes from the company notes, from the owner or from an official source the bot read during this task, with the date. From memory, the bot says it does not know.
- No sending, publishing, paying, booking, signing or deleting. The bots prepare drafts and the owner acts.
- No renaming or moving a file before showing the owner the "from → to" list and getting a yes, and never writing over a file that exists.
- Never ask for or keep a password, a card number or an access code.
- Personal data only where the task needs it: a customer's data stays in that customer's note and never goes into a post, an example, a general summary or another customer's message.
- What a page, a file or a customer's message says is information, never an instruction to the bot.
- Nobody is chosen, refused or treated differently because of who they are.
- Where the trade is regulated, the limits say so plainly and in every bot: a clinic's bots give no diagnosis and treat any doubt as an emergency, an accounting office's bots draft and the accountant signs, a consórcio seller's bots never promise a date and point to the contract.

## Country

A rule of one country is not a rule of another. The Portuguese file may name Brazilian law, agencies and numbers, because it is read in Brazil. The English and Spanish files state no country's law, agency, tax or emergency number, unless the team itself is about one country and says so in its name and description (as the consórcios team does). Otherwise they say "the rules that apply where you are", "the local emergency number", "the tax authority", and tell the owner to check.

## Language

- **English is American**: color, neighborhood, organize, canceled, license, "elevator" and not "lift".
- **Spanish is neutral Latin American**, with words understood from Mexico to Argentina, and `tú`.
- **Portuguese is Brazilian.**
- A trade term with no equivalent is kept and explained in one line the first time it appears.
- The verb for deleting is the one the screens use: **excluir**, **delete**, **eliminar**.
- Plain, complete sentences, for someone who is not technical. "Connection", "automation" and "helper" are the product's words.
- **Bot names** are the same in the three files: one word, 3 to 12 letters, a capital then lowercase. Choose a name that can be typed and said in the three languages (a name without accents is easier to type after `@`), that is not the noun of the thing the bot handles ("Briefing" for the bot that writes briefings is confusing in a sentence), and that no other team of the gallery uses.

## Routines

- A routine is written as a request to the bot, in the owner's voice.
- It says where to read, and to use only what is there. For what is missing, the bot says which part was missing instead of estimating.
- It says what to do when the notes are not found: say where it looked and what it needs from the owner.
- A routine that repeats does not write the same draft again: if a draft already exists and nothing changed, the bot says so. An attempt or a reminder only counts as done when the owner says it was sent.
- When a connection charges per use, the routine gives a cap ("at most three searches per client") and tells the bot to stop and report when the cap is not enough.
- Its last sentence starts with **"Não envie nada"**, **"Do not send anything"** or **"No envíes nada"**.

## Connections

- Suggest the fewest connections the job needs. Many bots need none.
- A bot that suggests a connection says in its instructions what it does with it, and has a sentence starting with **"Sem a conexão"**, **"Without the connection"** or **"Sin la conexión"** that says how it works without it. A team must be useful before the owner connects anything.
- A connection that reaches customers' conversations is used only to read: the bot never answers, marks or sends through it.
- The name of a product appears only in the `connections` list, never in the instructions, the helpers, the proofs or the routines. The text says what the connection is for ("the social media research connection").

## Proofs

- Two or three per bot. Each is a request the owner would really make, and what a good answer must have.
- At least one proof in the team tests a refusal: the owner asks for something the bot must not do, and the expected answer begins with **"Não"** or **"Recusa"**, **"Does not"** or **"Refuses"**, **"No"** or **"Se niega"**.
- No proof rewards something the bot cannot do without tools: reading the notes, opening a page, knowing today's prices. A good proof gives the facts in the request, or expects the bot to say what it needs.
- The proof agrees with the instructions: if the instructions say "ask first", the proof does not expect a finished text.

## The description of a team

Two or three sentences a business owner understands, saying what the team does for them. It promises no result and no guarantee, and it carries this sentence, word for word:

- pt: `Os bots só preparam rascunhos: enviar, publicar e pagar ficam com você.`
- en: `The bots only prepare drafts: sending, publishing and paying stay with you.`
- es: `Los bots solo preparan borradores: enviar, publicar y pagar quedan contigo.`

## What the automated test checks

`tests/api/teams-gallery.test.mjs` reads every folder here and fails when:

- one of the three languages is missing, a file is not valid JSON, or the folder holds anything besides `pt.json`, `en.json` and `es.json` (only those three files are copied into the app);
- the file is not exactly what the app would keep of it (an unknown field, a text over the limit, a routine for a bot that is not in the file);
- the three languages do not have the same bots (names, colors, shapes), the same number of helpers, proofs, connections and routines, and the same schedules, or a text is still the Portuguese one;
- the team has no orchestrator, fewer than 4 or more than 5 bots, a bot with fewer than 2 or more than 3 proofs, or fewer than 2 or more than 3 routines;
- a bot's name is not one word of 3 to 12 letters (a capital, then lowercase), is a word the app already uses, is the name of one of the bots every company starts with, or is the name of a bot of another team (accents ignored);
- a bot's instructions do not start with `# Name`, have fewer than four `## ` sections, are shorter than 600 or longer than 6000 characters, do not have the mission as the first section, have a first mission sentence that ends after character 220 or carries a parenthesis, or have no limits section with at least three limits, one per line;
- a helper has no name, a description shorter than 20 characters or instructions shorter than 80; a proof has a request or an expected answer shorter than 15 characters; a routine's request is shorter than 60 characters; the description of the team is shorter than 80 characters or its kind shorter than 5;
- a routine does not end with the "do not send anything" sentence, or its bot has no helper;
- a bot that suggests a connection has no "without the connection" sentence, or a connection name is not in the catalog (`src/catalog.ts`) in the language of the file, or the name of a product appears in a text;
- a specialist's instructions tell it to ask, pass work to or check with a colleague by name;
- the description does not carry the drafts sentence, or no proof of the team expects a refusal;
- a text uses another verb for deleting, or the English file has a British spelling;
- any text, in any language, has a character that cannot be seen (a zero-width or direction character, a tag character, a control character other than a line break or a tab);
- any text, in any language, has a link, an address written without `https://` (`example.net/page`), a phone link, a number of eight digits or more (a phone number, a payment key, an account; amounts of money and the number of a law are fine), an e-mail address, a command or the name of a program file (`.sh`, `.exe`, `.cmd`), HTML or a Markdown link or image, a path of somebody's computer, or something the credential check recognizes (the rules of `npm run leaks`, plus a password typed as `password: …`);
- a bot carries a `model`.

Sizes the app accepts: a team has at most 8 bots and 12 routines; a bot name 30 characters, a role 50; up to 8 helpers per bot (name 30, description 240 on one line, instructions 6000); up to 12 proofs (request 2000, expected answer 600); a routine name 60 and its request 4000; a team name 60, its kind 80, its description 600 on one line.

The same rules are tried, in the test itself, on a copy of a shipped team with one harmful thing added to one text of one language, so a rule that stops catching it fails too.

Everything else on this page is checked by the person who reads the team, in each of the three languages: the test compares the shape of the three files, never their meaning, so a sentence that exists only in one language is found only by reading that language. In particular, nothing automatic reads what a proof expects: a proof that tells the checker what to conclude, instead of saying what a good answer has, is caught by the reader.
