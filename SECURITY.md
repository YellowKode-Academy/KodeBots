# Security

KodeBots runs on your own computer and drives the Claude Code you already have. It keeps your data in `~/.kodebots`, stores connection credentials encrypted, and asks you before a bot gets a new access. The known limits are listed in the README, under "Known limits".

## Reporting a problem

If you find a way for a bot, a web page, a shared bot file or another program to read credentials, escape the rules the owner set, or change what KodeBots keeps as its own files, please report it in private:

1. Open the repository on GitHub.
2. Go to **Security → Report a vulnerability**.
3. Say what you did, what happened and what you expected. Steps that reproduce it help the most.

Please do not open a public issue for this kind of problem, and never paste a real credential in a report: a made-up value shows the problem just as well.

## What every change is checked for

- `npm test` includes the security tests in `tests/security/`: who may call the local API, safe command lines on Windows, paths, credentials, and the rules that keep bots away from KodeBots' own files.
- `npm run leaks` looks for credentials in the files git publishes. It says where and which rule, never the value.
- Both run on Windows, macOS and Linux for every push and pull request.
