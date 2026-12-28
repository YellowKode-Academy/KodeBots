# Ready teams

Each folder here is one team of the gallery the owner sees in **Bots → Ready teams**: a coordinator and a few specialists for one kind of business, with their instructions, helpers, proofs and suggested routines.

The gallery ships inside the app. KodeBots never downloads a team from the internet: a team reaches people by being merged into this folder, or as a file one person sends to another (**Export a team** and **Import a team from a file**, on the same screen).

Anyone can add a team with a pull request.

## The fastest way to write one

1. Build the team in your own KodeBots: create the bots, write their instructions, add helpers and proofs, create the routines.
2. Open **Bots → Ready teams → Export a team**, choose the bots and save the file.
3. Create `teams/<id>/` (lower-case letters, numbers and hyphens) and put the file there three times, one per language: `pt.json` (Brazilian Portuguese), `en.json` and `es.json`. Translate every text a person or a bot reads. Bot names, colours, shapes and schedules stay the same in the three files.
4. Run `npm test`. The checks below must pass.

## What a team file holds

```json
{
  "kodebots": "team",
  "version": 1,
  "team": {
    "name": "Flower shop",
    "kind": "Neighbourhood flower shop",
    "icon": "💐",
    "description": "Two or three sentences a shop owner understands, saying what this team does for them.",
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
        "model": "",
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
- `shape` is `blob`, `squircle` or `hex`. `model` stays empty, so each owner keeps the model they chose.
- `every` is `day`, `weekdays`, `week` or `month`. `weekday` goes from 0 (Sunday) to 6 and counts when `every` is `week`; `monthDay` goes from 1 to 31 and counts when `every` is `month`. `time` is `HH:MM`.
- `connections` are only names, so the owner knows what is worth connecting. Use the name the connection has in the KodeBots catalog (Connections screen), in the language of the file.
- A proof is answered by the bot **without tools**: write requests the bot can answer with its instructions alone.

## What a team file never holds

A file says who the bots are and how they work. It never says what they may do. There is no field for autonomy, permissions, connections with an address, credentials, memory or conversations, and anything extra in the file is ignored when it is read.

When an owner installs a team:

- they read every bot's instructions and every routine first;
- the bots start with no connections and with the default autonomy;
- the routines are created turned off, so nothing runs or spends until the owner turns one on;
- nothing that exists is replaced: a bot whose name is taken gets a number;
- who coordinates the company only changes if the owner ticks that choice.

## What the automated test checks

`tests/api/teams-gallery.test.mjs` reads every folder here and fails when:

- one of the three languages is missing, or a file is not valid JSON;
- the file is not exactly what the app would keep of it (an unknown field, a text over the limit, a routine for a bot that is not in the file);
- the three languages do not have the same bots (names, colours, shapes), the same number of helpers, proofs and routines, and the same schedules;
- the team has no orchestrator, fewer than 4 or more than 5 bots, a bot with fewer than 2 or more than 3 proofs, or fewer than 2 or more than 3 routines;
- a bot is named like one of the bots every company starts with, or like a bot of another team of the gallery;
- a connection name is not in the catalog (`src/catalog.ts`) in the language of the file;
- a file has a link, an e-mail address or a path of somebody's computer.

## Writing good instructions

- Write for one kind of business, in the words its owner uses. A bakery owner should recognise the bakery.
- Say what the bot does, how it works and where it stops. The limits matter most.
- Where the business is regulated, the limits say so plainly: a clinic's bots give no diagnosis, an accounting office's bots draft and the accountant signs, a consórcio seller's bots never promise a date.
- A bot never makes up a price, a rate or a rule: it reads the company notes or asks the owner.
- The bots prepare drafts. The owner reviews and sends.
- Use made-up company names and numbers in examples. Never a real person's data.
