// KodeBots: blocks dangerous commands and protected files. Exit code 2 refuses the action
// and the message on stderr is shown to the bot. Anything that goes wrong in here refuses
// too: a guard that cannot judge must not wave the action through.
// The rules themselves are in guard-rules.mjs; read the note there about what they cannot see.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2];

// This script runs on its own, outside the app: the owner's language comes from a file KodeBots keeps next to it.
let locale = 'en';
try {
  const saved = JSON.parse(readFileSync(path.join(here, 'locale.json'), 'utf8')).locale;
  if (['en', 'es', 'pt'].includes(saved)) locale = saved;
} catch {
  /* no language saved yet */
}

const TEXT = {
  en: {
    blocked: (why) => `Blocked by KodeBots: ${why}`,
    askOwner: (what) => `${what}. Ask the owner to do this by hand.`,
    protectedFile: (name) => `${name} is on the list of protected files.`,
    protectedInCommand: (name) => `${name} is on the list of protected files and cannot appear in commands.`,
    protectedReached: (name) => `${name} is on the list of protected files and this action would reach it. Point it at the exact files you need or at a narrower folder.`,
    ownFile: (name) => `${name} is where KodeBots keeps its own settings and credentials, and bots do not open it.`,
    ownFolder: 'the folder this action would go through is where KodeBots keeps its own settings and credentials, and bots do not open it. Point it at a narrower folder.',
    trace: { diary: 'the log of what the bots did can be read, but only KodeBots writes in it.', trash: 'what is in the KodeBots trash can be read, but a bot does not change or erase it. The owner recovers items in Settings.' },
    broken: 'the safety check could not read this action, so it was refused. Tell the owner that the KodeBots guard had a problem.',
    rmrf: 'deleting whole folders (rm -rf)',
    rmdir: 'deleting whole folders',
    findDelete: 'deleting many files at once (find -delete)',
    format: 'formatting or partitioning a disk',
    shutdown: 'shutting down or restarting the computer',
    forcePush: 'forcing a push to Git (push --force)',
    discard: 'discarding unsaved work in Git',
    registry: 'deleting Windows registry keys',
    download: 'downloading and running a program from the internet',
    encoded: 'running a command written in code that cannot be read',
  },
  es: {
    blocked: (why) => `Bloqueado por KodeBots: ${why}`,
    askOwner: (what) => `${what}. Pídele al dueño que lo haga manualmente.`,
    protectedFile: (name) => `${name} está en la lista de archivos protegidos.`,
    protectedInCommand: (name) => `${name} está en la lista de archivos protegidos y no puede aparecer en comandos.`,
    protectedReached: (name) => `${name} está en la lista de archivos protegidos y esta acción llegaría a él. Apunta a los archivos exactos que necesitas o a una carpeta más específica.`,
    ownFile: (name) => `${name} es donde KodeBots guarda sus propios ajustes y credenciales, y los bots no lo abren.`,
    ownFolder: 'la carpeta que esta acción recorrería es donde KodeBots guarda sus propios ajustes y credenciales, y los bots no la abren. Apunta a una carpeta más específica.',
    trace: { diary: 'el registro de lo que hicieron los bots se puede leer, pero solo KodeBots escribe en él.', trash: 'lo que está en la papelera de KodeBots se puede leer, pero un bot no lo cambia ni lo borra. El dueño recupera los elementos en Ajustes.' },
    broken: 'la verificación de seguridad no pudo leer esta acción, así que fue rechazada. Avísale al dueño que la protección de KodeBots tuvo un problema.',
    rmrf: 'borrar carpetas enteras (rm -rf)',
    rmdir: 'borrar carpetas enteras',
    findDelete: 'borrar muchos archivos de una vez (find -delete)',
    format: 'formatear o particionar un disco',
    shutdown: 'apagar o reiniciar la computadora',
    forcePush: 'forzar el envío a Git (push --force)',
    discard: 'descartar trabajo no guardado en Git',
    registry: 'borrar claves del registro de Windows',
    download: 'descargar y ejecutar un programa de internet',
    encoded: 'ejecutar un comando escrito en un código que no se puede leer',
  },
  pt: {
    blocked: (why) => `Bloqueado pelo KodeBots: ${why}`,
    askOwner: (what) => `${what}. Peça ao dono para fazer isso manualmente.`,
    protectedFile: (name) => `${name} está na lista de arquivos protegidos.`,
    protectedInCommand: (name) => `${name} está na lista de arquivos protegidos e não pode aparecer em comandos.`,
    protectedReached: (name) => `${name} está na lista de arquivos protegidos e esta ação chegaria até ele. Aponte para os arquivos exatos de que precisa ou para uma pasta mais específica.`,
    ownFile: (name) => `${name} é onde o KodeBots guarda os próprios ajustes e credenciais, e os bots não abrem.`,
    ownFolder: 'a pasta que esta ação percorreria é onde o KodeBots guarda os próprios ajustes e credenciais, e os bots não abrem. Aponte para uma pasta mais específica.',
    trace: { diary: 'o diário do que os bots fizeram pode ser lido, mas só o KodeBots escreve nele.', trash: 'o que está na lixeira do KodeBots pode ser lido, mas um bot não altera nem apaga. O dono recupera os itens em Ajustes.' },
    broken: 'a verificação de segurança não conseguiu ler esta ação, então ela foi recusada. Avise o dono de que a proteção do KodeBots teve um problema.',
    rmrf: 'apagar pastas inteiras (rm -rf)',
    rmdir: 'apagar pastas inteiras',
    findDelete: 'apagar muitos arquivos de uma vez (find -delete)',
    format: 'formatar ou particionar disco',
    shutdown: 'desligar ou reiniciar o computador',
    forcePush: 'forçar envio ao Git (push --force)',
    discard: 'descartar trabalho não salvo no Git',
    registry: 'apagar chaves do registro do Windows',
    download: 'baixar e executar um programa da internet',
    encoded: 'executar um comando escrito em um código que não dá para ler',
  },
};
const text = TEXT[locale];

const block = (why) => {
  console.error(text.blocked(why));
  process.exit(2);
};

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('not a tool call');
  if (mode !== 'cmd' && mode !== 'files') throw new Error('unknown mode');
  const rules = await import('./guard-rules.mjs');
  const call = input.tool_input ?? {};

  // A dangerous command is named for what it is, before anything else is said about it.
  const why = mode === 'cmd' && call.command !== undefined ? rules.judgeCommand(call.command, input.tool_name) : null;
  if (why) block(text.askOwner(text[why]));

  // The data folder is the one this script was copied into.
  const own = rules.judgeOwnFiles(input.tool_name, call, path.dirname(here), input.cwd);
  if (own) block(own === rules.WHOLE_FOLDER ? text.ownFolder : text.ownFile(own));

  // Nothing is destroyed without a trace, so the trace itself is not a bot's to rewrite.
  const trace = rules.judgeTrace(input.tool_name, call, path.dirname(here), input.cwd);
  if (trace) block(text.trace[trace]);

  if (mode === 'files') {
    let patterns = [];
    let saved = null;
    try {
      saved = readFileSync(path.join(here, 'protect.json'), 'utf8');
    } catch {
      /* no list yet: nothing is protected */
    }
    // A list that is there but cannot be read is a broken guard, not an empty list.
    if (saved !== null) patterns = JSON.parse(saved);
    if (!Array.isArray(patterns)) throw new Error('bad list');
    const hit = rules.judgeFiles(input.tool_name, call, patterns, input.cwd);
    if (hit) block(hit.reached ? text.protectedReached(hit.name) : hit.shell ? text.protectedInCommand(hit.name) : text.protectedFile(hit.name));
  }
} catch {
  block(text.broken);
}
