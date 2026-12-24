// Minimal MCP server over stdio for the connection tests: answers initialize and tools/list.
// Usage: kbfakemcp [ok|crash|rpc-error]. Records each start in <KB_FAKE_DIR>/mcp-calls.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const mode = process.argv[2] ?? 'ok';
const ctl = process.env.KB_FAKE_DIR;
if (ctl && fs.existsSync(ctl)) {
  // Only says whether the planted test credential arrived as an environment variable.
  const got = process.env.KB_TEST_TOKEN === 'sk-test-PLANTED-9f3a' ? 'planted' : process.env.KB_TEST_TOKEN ? 'other' : 'not set';
  fs.appendFileSync(path.join(ctl, 'mcp-calls.jsonl'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), token: got }) + '\n');
}
if (mode === 'crash') process.exit(1);

const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'kb-fake-mcp', version: '0.0.0' } } });
  if (msg.method === 'tools/list') {
    if (mode === 'rpc-error') return send({ id: msg.id, error: { code: -32000, message: 'fake failure' } });
    send({
      id: msg.id,
      result: {
        tools: [
          { name: 'read_thing', description: 'Reads   a thing', annotations: { readOnlyHint: true } },
          { name: 'write_thing', description: 'Writes a thing' },
          { name: 'bad name!', description: 'dropped: the name is not a tool name' },
        ],
      },
    });
  }
});
