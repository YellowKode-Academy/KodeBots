#!/usr/bin/env node
// KodeBots local media studio: a stdio MCP server that gives the bots a voice, ears, eyes
// and a simple video maker, all running on this computer with free programs.
//
//   node server/local/media.mjs                  the MCP server (newline-delimited JSON-RPC on stdio)
//   node server/local/media.mjs --status --json  what is ready and what is still to download
//   node server/local/media.mjs --setup speak|transcribe|vision|all
//                                                downloads what is missing, progress as NDJSON
//   --workdir <folder>                           the folder file names are read against
//                                                (default: the folder the server starts in)
//
// Plain Node, no npm dependency. Nothing is downloaded during a tool call: downloads only
// happen in --setup, which the owner starts from the app.

import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IS_WIN = process.platform === 'win32';
export const SERVER_INFO = { name: 'kodebots-media', title: 'KodeBots local studio', version: '0.1.0' };

// ---------------------------------------------------------------------------------------
// Protocol versions. Checked against https://modelcontextprotocol.io/specification/2026-07-28
// (basic/versioning, basic/transports/stdio, server/discover, server/tools) in December 2026.
// Revision 2026-07-28 has no handshake: every request carries its version in `_meta`.
// Revisions up to 2025-11-25 open with `initialize`. This server speaks both.
// ---------------------------------------------------------------------------------------
export const MODERN_VERSIONS = ['2026-07-28'];
export const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CLIENT_CAPS = 'io.modelcontextprotocol/clientCapabilities';
const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';
const E_PARSE = -32700;
const E_REQUEST = -32600;
const E_METHOD = -32601;
const E_PARAMS = -32602;
const E_INTERNAL = -32603;
const E_VERSION = -32022;

// ---------------------------------------------------------------------------------------
// What gets downloaded by --setup. Every URL, size and hash below was read on the
// maintainer's own page; nothing here is guessed.
// ---------------------------------------------------------------------------------------

// Kokoro v1.0 for kokoro-onnx. Files, sizes and sha256 from the release assets listed at
// https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1 (the URLs the
// README and https://pypi.org/project/kokoro-onnx/ give).
const KOKORO_FILES = [
  {
    name: 'kokoro-v1.0.onnx',
    url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/kokoro-v1.0.onnx',
    bytes: 325505369,
    sha256: 'beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a',
  },
  {
    name: 'voices-v1.0.bin',
    url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/voices-v1.0.bin',
    bytes: 28214398,
    sha256: 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
  },
];

// Voice ids from https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md (the list the
// kokoro-onnx README points to). The first of each language is the default: the best graded
// English voice (af_heart, grade A) and the female voice of Spanish and Brazilian Portuguese.
export const VOICES = {
  en: ['af_heart', 'af_bella', 'af_nicole', 'af_aoede', 'af_kore', 'af_sarah', 'af_alloy', 'af_nova', 'af_sky', 'af_jessica', 'af_river',
    'am_fenrir', 'am_michael', 'am_puck', 'am_echo', 'am_eric', 'am_liam', 'am_onyx', 'am_adam', 'am_santa',
    'bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily', 'bm_fable', 'bm_george', 'bm_lewis', 'bm_daniel'],
  es: ['ef_dora', 'em_alex', 'em_santa'],
  pt: ['pf_dora', 'pm_alex', 'pm_santa'],
};
export const LANGS = ['pt', 'en', 'es'];

// Whisper "small" (multilingual) converted for faster-whisper, from
// https://huggingface.co/Systran/faster-whisper-small (the repository faster-whisper itself maps
// "small" to in faster_whisper/utils.py). Pinned to one revision so the files cannot change
// under us; sizes and the sha256 of the large file from the Hub's file listing.
const WHISPER_NAME = 'faster-whisper-small';
const WHISPER_REV = '536b0662742c02347bc0e980a01041f333bce120';
const WHISPER_BASE = `https://huggingface.co/Systran/faster-whisper-small/resolve/${WHISPER_REV}/`;
const WHISPER_FILES = [
  { name: 'config.json', bytes: 2370 },
  { name: 'tokenizer.json', bytes: 2203239 },
  { name: 'vocabulary.txt', bytes: 459861 },
  { name: 'model.bin', bytes: 483546902, sha256: '3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671' },
].map((f) => ({ ...f, url: WHISPER_BASE + f.name }));

// Vision model served by Ollama: https://ollama.com/library/gemma3 (tag 4b: text and image
// input, "over 140 languages", 3.4 GB). Size is the sum of the layers in the registry manifest.
// API calls follow https://docs.ollama.com/api/chat, /api/pull and /api/tags.
export const VISION_MODEL = 'gemma3:4b';
const VISION_BYTES = 3350272259;
const OLLAMA_DEFAULT_URL = 'http://127.0.0.1:11434';

// Python packages that uv installs for the two helper scripts (sum of the wheels for this
// kind of computer; an estimate, since it varies a little by system).
const PACKAGES_BYTES = { speak: 50_000_000, transcribe: 100_000_000 };

const SPEAK_SCRIPT = path.join(HERE, 'speak.py');
const TRANSCRIBE_SCRIPT = path.join(HERE, 'transcribe.py');

const AUDIO_OUT = ['.wav', '.mp3'];
const TEXT_OUT = ['.txt', '.srt'];
const VIDEO_OUT = ['.mp4'];
const IMAGE_IN = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'];
const MEDIA_IN = ['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.flac', '.wma', '.amr', '.webm', '.mp4', '.m4v', '.mov', '.mkv', '.avi', '.mpeg', '.mpg', '.3gp'];
const AUDIO_IN = MEDIA_IN;

const MAX_TEXT = 20000;
const MAX_CHUNK = 220; // Kokoro reads best in pieces of 100 to 200 symbols (VOICES.md)
const MAX_IMAGES = 60;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 3600;
const MAX_REPLY_CHARS = 40000;
const FPS = 30;
const IDLE_MS = 180_000; // a helper that nobody used for three minutes gives its memory back

// ---------------------------------------------------------------------------------------
// Language. Sentences a shop owner understands, saying what to do next.
// ---------------------------------------------------------------------------------------
export function currentLocale() {
  const raw = String(process.env.KODEBOTS_LOCALE || 'en').toLowerCase();
  if (raw.startsWith('pt')) return 'pt';
  if (raw.startsWith('es')) return 'es';
  return 'en';
}

export const TEXT = {
  en: {
    'where': 'KodeBots → Connections → Local studio',
    'prepare.speak': 'The voice is not ready on this computer yet. Ask the owner to open KodeBots → Connections → Local studio and click Prepare next to "Voice" (download of about {size}).',
    'prepare.transcribe': 'Transcription is not ready on this computer yet. Ask the owner to open KodeBots → Connections → Local studio and click Prepare next to "Transcription" (download of about {size}).',
    'prepare.vision': 'Reading images is not ready on this computer yet. Ask the owner to open KodeBots → Connections → Local studio and click Prepare next to "Images" (download of about {size}).',
    'need.uv': 'This needs a free program called uv, which is not installed on this computer. Ask the owner to open KodeBots → Connections → Local studio, which shows how to install it.',
    'need.ffmpeg': 'This needs a free program called FFmpeg, which is not installed on this computer. Ask the owner to open KodeBots → Connections → Local studio, which shows how to install it.',
    'need.ollama': 'This needs a free program called Ollama, which is not installed on this computer. Ask the owner to open KodeBots → Connections → Local studio, which shows how to install it.',
    'ollama.down': 'Ollama is installed but did not answer. Ask the owner to open the Ollama program and try again.',
    'ollama.remote': 'The Ollama address must be on this computer (127.0.0.1 or localhost). Images are never sent to another machine.',
    'arg.required': 'The field "{name}" is missing.',
    'arg.string': 'The field "{name}" must be text.',
    'arg.number': 'The field "{name}" must be a number between {min} and {max}.',
    'arg.long': 'The field "{name}" is too long (limit of {max} characters).',
    'text.empty': 'There is no text to read aloud.',
    'text.long': 'The text is too long to read in one go ({count} characters; the limit is {max}). Split it into parts and make one audio file for each.',
    'lang.unknown': 'The language must be pt (Portuguese), en (English) or es (Spanish).',
    'lang.code': 'The language must be a two-letter code, such as pt, en or es. Leave it out to detect it automatically.',
    'voice.unknown': 'There is no voice called "{voice}". Voices for this language: {list}.',
    'file.missing': 'File not found: {path}',
    'file.kind': 'This kind of file is not accepted here: {path}. Accepted: {list}.',
    'file.big': 'The file is too big: {path} ({size}; the limit is {max}).',
    'file.notimage': 'This file is not an image that can be opened: {path}',
    'out.outside': 'The file can only be saved inside the bot\'s folder or the KodeBots data folder. Use a simple name such as "{example}".',
    'out.ext': 'The name of the file to save must end in {list}.',
    'out.name': 'This is not a valid file name: {name}',
    'mp3.ffmpeg': 'Saving as .mp3 needs the free program FFmpeg, which is not installed. Use a name ending in .wav, or ask the owner to install FFmpeg (KodeBots → Connections → Local studio shows how).',
    'images.empty': 'Give at least one image.',
    'images.many': 'Too many images ({count}; the limit is {max}).',
    'video.long': 'The video would be too long ({seconds} seconds; the limit is {max}).',
    'orientation': 'The orientation must be "vertical" or "horizontal".',
    'timeout': 'It took too long and was stopped after {seconds} seconds. Try again with something smaller.',
    'cancelled': 'Stopped before finishing.',
    'failed': 'It did not work: {detail}',
    'decode': 'This file could not be read as audio or video: {path}',
    'nosound': 'No speech was found in this file.',
    'unspeakable': 'There is nothing to read aloud in this text.',
    'speak.done': 'Audio saved: {path}\nDuration: {seconds} seconds\nVoice: {voice}\nLanguage: {lang}',
    'transcribe.head': 'Language: {lang}\nDuration: {seconds} seconds',
    'transcribe.saved': 'Saved: {path}',
    'transcribe.cut': '(The text was cut here because it is long. Give a name in "output" to save all of it to a file.)',
    'video.done': 'Video saved: {path}\nDuration: {seconds} seconds\nSize: {width}x{height}\nImages: {count}\nSound: {sound}',
    'yes': 'yes',
    'no': 'no',
    'describe.default': 'Describe this image: what it shows, any text written on it, and anything that looks wrong or unusual.',
    'describe.system': 'You describe images for the owner of a small business. Be accurate and concrete, copy any text you see exactly, and do not invent details. Always answer in English.',
    'status.title': 'Local studio on this computer',
    'status.ready': 'ready',
    'status.notready': 'not ready',
    'ability.speak': 'Voice (text to audio)',
    'ability.transcribe': 'Transcription (audio or video to text)',
    'ability.describe_image': 'Images (describe a picture)',
    'ability.make_video': 'Video (images and narration to a video)',
    'ok.speak': 'Ready. It reads texts aloud in Portuguese, English and Spanish.',
    'ok.transcribe': 'Ready. It turns audio and video into text.',
    'ok.describe_image': 'Ready. It looks at an image and describes it.',
    'ok.make_video': 'Ready. It joins images and narration into a video.',
    'setup.nouv': 'The program uv was not found. Install it first, then try again.',
    'setup.noollama': 'The program Ollama was not found. Install it first, then try again.',
    'setup.packages': 'The helper programs could not be installed. Check the internet connection and try again.',
    'setup.download': 'The download of {name} did not finish. Check the internet connection and try again; it continues from where it stopped.',
    'setup.corrupt': 'The file {name} arrived damaged and was thrown away. Try again.',
    'setup.pull': 'Ollama could not download the model: {detail}',
    'setup.usage': 'Use: --setup speak|transcribe|vision|all',
  },
  es: {
    'where': 'KodeBots → Conexiones → Estudio local',
    'prepare.speak': 'La voz todavía no está lista en esta computadora. Pide al dueño que abra KodeBots → Conexiones → Estudio local y haga clic en Preparar junto a "Voz" (descarga de unos {size}).',
    'prepare.transcribe': 'La transcripción todavía no está lista en esta computadora. Pide al dueño que abra KodeBots → Conexiones → Estudio local y haga clic en Preparar junto a "Transcripción" (descarga de unos {size}).',
    'prepare.vision': 'La lectura de imágenes todavía no está lista en esta computadora. Pide al dueño que abra KodeBots → Conexiones → Estudio local y haga clic en Preparar junto a "Imágenes" (descarga de unos {size}).',
    'need.uv': 'Esto necesita un programa gratuito llamado uv, que no está instalado en esta computadora. Pide al dueño que abra KodeBots → Conexiones → Estudio local, que muestra cómo instalarlo.',
    'need.ffmpeg': 'Esto necesita un programa gratuito llamado FFmpeg, que no está instalado en esta computadora. Pide al dueño que abra KodeBots → Conexiones → Estudio local, que muestra cómo instalarlo.',
    'need.ollama': 'Esto necesita un programa gratuito llamado Ollama, que no está instalado en esta computadora. Pide al dueño que abra KodeBots → Conexiones → Estudio local, que muestra cómo instalarlo.',
    'ollama.down': 'Ollama está instalado pero no respondió. Pide al dueño que abra el programa Ollama y vuelva a intentarlo.',
    'ollama.remote': 'La dirección de Ollama tiene que estar en esta computadora (127.0.0.1 o localhost). Las imágenes nunca se envían a otra máquina.',
    'arg.required': 'Falta el campo "{name}".',
    'arg.string': 'El campo "{name}" tiene que ser texto.',
    'arg.number': 'El campo "{name}" tiene que ser un número entre {min} y {max}.',
    'arg.long': 'El campo "{name}" es demasiado largo (límite de {max} caracteres).',
    'text.empty': 'No hay texto para leer en voz alta.',
    'text.long': 'El texto es demasiado largo para leerlo de una vez ({count} caracteres; el límite es {max}). Divídelo en partes y haz un audio para cada una.',
    'lang.unknown': 'El idioma tiene que ser pt (portugués), en (inglés) o es (español).',
    'lang.code': 'El idioma tiene que ser un código de dos letras, como pt, en o es. Déjalo vacío para detectarlo automáticamente.',
    'voice.unknown': 'No existe una voz llamada "{voice}". Voces de este idioma: {list}.',
    'file.missing': 'No se encontró el archivo: {path}',
    'file.kind': 'Este tipo de archivo no se acepta aquí: {path}. Se aceptan: {list}.',
    'file.big': 'El archivo es demasiado grande: {path} ({size}; el límite es {max}).',
    'file.notimage': 'Este archivo no es una imagen que se pueda abrir: {path}',
    'out.outside': 'El archivo solo se puede guardar dentro de la carpeta del bot o de la carpeta de datos de KodeBots. Usa un nombre simple, como "{example}".',
    'out.ext': 'El nombre del archivo para guardar tiene que terminar en {list}.',
    'out.name': 'Este no es un nombre de archivo válido: {name}',
    'mp3.ffmpeg': 'Guardar como .mp3 necesita el programa gratuito FFmpeg, que no está instalado. Usa un nombre terminado en .wav, o pide al dueño que instale FFmpeg (KodeBots → Conexiones → Estudio local muestra cómo).',
    'images.empty': 'Indica al menos una imagen.',
    'images.many': 'Demasiadas imágenes ({count}; el límite es {max}).',
    'video.long': 'El video quedaría demasiado largo ({seconds} segundos; el límite es {max}).',
    'orientation': 'La orientación tiene que ser "vertical" u "horizontal".',
    'timeout': 'Tardó demasiado y se detuvo después de {seconds} segundos. Inténtalo de nuevo con algo más pequeño.',
    'cancelled': 'Se detuvo antes de terminar.',
    'failed': 'No funcionó: {detail}',
    'decode': 'No se pudo leer este archivo como audio o video: {path}',
    'nosound': 'No se encontró voz en este archivo.',
    'unspeakable': 'No hay nada para leer en voz alta en este texto.',
    'speak.done': 'Audio guardado: {path}\nDuración: {seconds} segundos\nVoz: {voice}\nIdioma: {lang}',
    'transcribe.head': 'Idioma: {lang}\nDuración: {seconds} segundos',
    'transcribe.saved': 'Guardado: {path}',
    'transcribe.cut': '(El texto se cortó aquí porque es largo. Indica un nombre en "output" para guardarlo completo en un archivo.)',
    'video.done': 'Video guardado: {path}\nDuración: {seconds} segundos\nTamaño: {width}x{height}\nImágenes: {count}\nSonido: {sound}',
    'yes': 'sí',
    'no': 'no',
    'describe.default': 'Describe esta imagen: qué muestra, cualquier texto escrito en ella y cualquier cosa que parezca incorrecta o fuera de lo común.',
    'describe.system': 'Describes imágenes para el dueño de un pequeño negocio. Sé preciso y concreto, copia exactamente cualquier texto que veas y no inventes detalles. Responde siempre en español.',
    'status.title': 'Estudio local en esta computadora',
    'status.ready': 'listo',
    'status.notready': 'no está listo',
    'ability.speak': 'Voz (texto a audio)',
    'ability.transcribe': 'Transcripción (audio o video a texto)',
    'ability.describe_image': 'Imágenes (describir una imagen)',
    'ability.make_video': 'Video (imágenes y narración a un video)',
    'ok.speak': 'Listo. Lee textos en voz alta en portugués, inglés y español.',
    'ok.transcribe': 'Listo. Convierte audio y video en texto.',
    'ok.describe_image': 'Listo. Mira una imagen y la describe.',
    'ok.make_video': 'Listo. Une imágenes y narración en un video.',
    'setup.nouv': 'No se encontró el programa uv. Instálalo primero y vuelve a intentarlo.',
    'setup.noollama': 'No se encontró el programa Ollama. Instálalo primero y vuelve a intentarlo.',
    'setup.packages': 'No se pudieron instalar los programas auxiliares. Revisa la conexión a internet y vuelve a intentarlo.',
    'setup.download': 'La descarga de {name} no terminó. Revisa la conexión a internet y vuelve a intentarlo; continúa desde donde se detuvo.',
    'setup.corrupt': 'El archivo {name} llegó dañado y se descartó. Vuelve a intentarlo.',
    'setup.pull': 'Ollama no pudo descargar el modelo: {detail}',
    'setup.usage': 'Uso: --setup speak|transcribe|vision|all',
  },
  pt: {
    'where': 'KodeBots → Conexões → Estúdio local',
    'prepare.speak': 'A voz ainda não está pronta neste computador. Peça ao dono para abrir KodeBots → Conexões → Estúdio local e clicar em Preparar ao lado de "Voz" (download de cerca de {size}).',
    'prepare.transcribe': 'A transcrição ainda não está pronta neste computador. Peça ao dono para abrir KodeBots → Conexões → Estúdio local e clicar em Preparar ao lado de "Transcrição" (download de cerca de {size}).',
    'prepare.vision': 'A leitura de imagens ainda não está pronta neste computador. Peça ao dono para abrir KodeBots → Conexões → Estúdio local e clicar em Preparar ao lado de "Imagens" (download de cerca de {size}).',
    'need.uv': 'Isto precisa de um programa gratuito chamado uv, que não está instalado neste computador. Peça ao dono para abrir KodeBots → Conexões → Estúdio local, que mostra como instalar.',
    'need.ffmpeg': 'Isto precisa de um programa gratuito chamado FFmpeg, que não está instalado neste computador. Peça ao dono para abrir KodeBots → Conexões → Estúdio local, que mostra como instalar.',
    'need.ollama': 'Isto precisa de um programa gratuito chamado Ollama, que não está instalado neste computador. Peça ao dono para abrir KodeBots → Conexões → Estúdio local, que mostra como instalar.',
    'ollama.down': 'O Ollama está instalado, mas não respondeu. Peça ao dono para abrir o programa Ollama e tentar de novo.',
    'ollama.remote': 'O endereço do Ollama tem que ser deste computador (127.0.0.1 ou localhost). As imagens nunca são enviadas para outra máquina.',
    'arg.required': 'Falta o campo "{name}".',
    'arg.string': 'O campo "{name}" tem que ser um texto.',
    'arg.number': 'O campo "{name}" tem que ser um número entre {min} e {max}.',
    'arg.long': 'O campo "{name}" é longo demais (limite de {max} caracteres).',
    'text.empty': 'Não há texto para ler em voz alta.',
    'text.long': 'O texto é longo demais para ler de uma vez ({count} caracteres; o limite é {max}). Divida em partes e faça um áudio para cada uma.',
    'lang.unknown': 'O idioma tem que ser pt (português), en (inglês) ou es (espanhol).',
    'lang.code': 'O idioma tem que ser um código de duas letras, como pt, en ou es. Deixe em branco para detectar automaticamente.',
    'voice.unknown': 'Não existe uma voz chamada "{voice}". Vozes deste idioma: {list}.',
    'file.missing': 'Arquivo não encontrado: {path}',
    'file.kind': 'Este tipo de arquivo não é aceito aqui: {path}. Aceitos: {list}.',
    'file.big': 'O arquivo é grande demais: {path} ({size}; o limite é {max}).',
    'file.notimage': 'Este arquivo não é uma imagem que possa ser aberta: {path}',
    'out.outside': 'O arquivo só pode ser salvo dentro da pasta do bot ou da pasta de dados do KodeBots. Use um nome simples, como "{example}".',
    'out.ext': 'O nome do arquivo para salvar tem que terminar em {list}.',
    'out.name': 'Este não é um nome de arquivo válido: {name}',
    'mp3.ffmpeg': 'Salvar como .mp3 precisa do programa gratuito FFmpeg, que não está instalado. Use um nome terminado em .wav, ou peça ao dono para instalar o FFmpeg (KodeBots → Conexões → Estúdio local mostra como).',
    'images.empty': 'Informe pelo menos uma imagem.',
    'images.many': 'Imagens demais ({count}; o limite é {max}).',
    'video.long': 'O vídeo ficaria longo demais ({seconds} segundos; o limite é {max}).',
    'orientation': 'A orientação tem que ser "vertical" ou "horizontal".',
    'timeout': 'Demorou demais e foi interrompido depois de {seconds} segundos. Tente de novo com algo menor.',
    'cancelled': 'Interrompido antes de terminar.',
    'failed': 'Não funcionou: {detail}',
    'decode': 'Não foi possível ler este arquivo como áudio ou vídeo: {path}',
    'nosound': 'Nenhuma fala foi encontrada neste arquivo.',
    'unspeakable': 'Não há nada para ler em voz alta neste texto.',
    'speak.done': 'Áudio salvo: {path}\nDuração: {seconds} segundos\nVoz: {voice}\nIdioma: {lang}',
    'transcribe.head': 'Idioma: {lang}\nDuração: {seconds} segundos',
    'transcribe.saved': 'Salvo: {path}',
    'transcribe.cut': '(O texto foi cortado aqui porque é longo. Informe um nome em "output" para salvar tudo em um arquivo.)',
    'video.done': 'Vídeo salvo: {path}\nDuração: {seconds} segundos\nTamanho: {width}x{height}\nImagens: {count}\nSom: {sound}',
    'yes': 'sim',
    'no': 'não',
    'describe.default': 'Descreva esta imagem: o que ela mostra, qualquer texto escrito nela e qualquer coisa que pareça errada ou fora do comum.',
    'describe.system': 'Você descreve imagens para o dono de um pequeno negócio. Seja preciso e concreto, copie exatamente qualquer texto que aparecer e não invente detalhes. Responda sempre em português do Brasil.',
    'status.title': 'Estúdio local neste computador',
    'status.ready': 'pronto',
    'status.notready': 'não está pronto',
    'ability.speak': 'Voz (texto para áudio)',
    'ability.transcribe': 'Transcrição (áudio ou vídeo para texto)',
    'ability.describe_image': 'Imagens (descrever uma imagem)',
    'ability.make_video': 'Vídeo (imagens e narração em um vídeo)',
    'ok.speak': 'Pronto. Lê textos em voz alta em português, inglês e espanhol.',
    'ok.transcribe': 'Pronto. Transforma áudio e vídeo em texto.',
    'ok.describe_image': 'Pronto. Olha uma imagem e descreve o que vê.',
    'ok.make_video': 'Pronto. Junta imagens e narração em um vídeo.',
    'setup.nouv': 'O programa uv não foi encontrado. Instale primeiro e tente de novo.',
    'setup.noollama': 'O programa Ollama não foi encontrado. Instale primeiro e tente de novo.',
    'setup.packages': 'Não foi possível instalar os programas auxiliares. Confira a conexão com a internet e tente de novo.',
    'setup.download': 'O download de {name} não terminou. Confira a conexão com a internet e tente de novo; ele continua de onde parou.',
    'setup.corrupt': 'O arquivo {name} chegou danificado e foi descartado. Tente de novo.',
    'setup.pull': 'O Ollama não conseguiu baixar o modelo: {detail}',
    'setup.usage': 'Uso: --setup speak|transcribe|vision|all',
  },
};

/** The sentence for `key` in the owner's language, with `{name}` slots filled. */
export function msg(key, values = {}, locale = currentLocale()) {
  const template = TEXT[locale]?.[key] ?? TEXT.en[key] ?? key;
  // A function as replacement, so `$&` and friends inside a value are never interpreted.
  return template.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
}

export function humanSize(bytes, locale = currentLocale()) {
  const comma = locale !== 'en';
  const fmt = (n, unit) => `${comma ? String(n).replace('.', ',') : n} ${unit}`;
  if (bytes >= 1e9) return fmt((bytes / 1e9).toFixed(1), 'GB');
  if (bytes >= 1e6) return fmt(Math.round(bytes / 1e6), 'MB');
  return fmt(Math.max(1, Math.round(bytes / 1e3)), 'KB');
}

/** A problem the model or the owner can act on. Its message is already in the owner's language. */
export class ToolError extends Error {}

/** Leaves only after what was written to stdout has gone out (pipes are asynchronous on Windows). */
function exitFlushed(code) {
  process.stdout.write('', () => process.exit(code));
}

function log(...parts) {
  // stdout belongs to the protocol; everything human goes to stderr.
  process.stderr.write(`[kodebots-media] ${parts.join(' ')}\n`);
}

// ---------------------------------------------------------------------------------------
// Folders and file names
// ---------------------------------------------------------------------------------------
export function dataHome() {
  return path.resolve(process.env.KODEBOTS_HOME || path.join(os.homedir(), '.kodebots'));
}

export function modelsDir() {
  return process.env.KODEBOTS_MEDIA_MODELS ? path.resolve(process.env.KODEBOTS_MEDIA_MODELS) : path.join(dataHome(), 'models');
}

const kokoroDir = () => path.join(modelsDir(), 'kokoro');
const whisperDir = () => path.join(modelsDir(), 'whisper', WHISPER_NAME);

/** The real location of a path that may not exist yet: links are followed on the part that does. */
function realish(p) {
  let existing = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(existing), ...rest.reverse());
    } catch {
      const up = path.dirname(existing);
      if (up === existing) return path.resolve(p);
      rest.push(path.basename(existing));
      existing = up;
    }
  }
}

function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function textArg(args, name, { required = false, max = 2000 } = {}) {
  const v = args[name];
  if (v === undefined || v === null || v === '') {
    if (required) throw new ToolError(msg('arg.required', { name }));
    return undefined;
  }
  if (typeof v !== 'string') throw new ToolError(msg('arg.string', { name }));
  if (v.length > max) throw new ToolError(msg('arg.long', { name, max }));
  if (v.includes('\0')) throw new ToolError(msg('arg.string', { name }));
  return v;
}

function numberArg(args, name, { min, max, fallback }) {
  const v = args[name];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new ToolError(msg('arg.number', { name, min, max }));
  return v;
}

/** An existing file the caller named, relative to the working folder or absolute. */
export function resolveInput(name, exts, cwd = process.cwd()) {
  const abs = path.resolve(cwd, name);
  let stat;
  try {
    stat = fs.statSync(abs);
  } catch {
    throw new ToolError(msg('file.missing', { path: name }));
  }
  if (!stat.isFile()) throw new ToolError(msg('file.missing', { path: name }));
  if (!exts.includes(path.extname(abs).toLowerCase())) throw new ToolError(msg('file.kind', { path: name, list: exts.join(', ') }));
  return abs;
}

const WINDOWS_DEVICES = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * Where a new file may go: inside the working folder or the KodeBots data folder, never in
 * the models folder, and only with one of the given endings.
 */
export function resolveOutput(name, exts, cwd = process.cwd()) {
  const example = `resultado${exts[0]}`;
  let ext = path.extname(name).toLowerCase();
  if (!ext && !/[\\/]$/.test(name)) {
    name += exts[0];
    ext = exts[0];
  }
  if (!exts.includes(ext)) throw new ToolError(msg('out.ext', { list: exts.join(', ') }));
  const abs = path.resolve(cwd, name);
  const base = path.basename(abs, path.extname(abs));
  // No device names, no characters Windows refuses, no hidden files.
  if (!base || base.startsWith('.') || WINDOWS_DEVICES.test(base) || /[<>:"|?*\x00-\x1f]/.test(path.basename(abs)) || /[. ]$/.test(base)) {
    throw new ToolError(msg('out.name', { name }));
  }
  const real = realish(abs);
  const roots = [realish(cwd), realish(dataHome())];
  if (!roots.some((root) => isInside(root, real))) throw new ToolError(msg('out.outside', { example }));
  const models = realish(modelsDir());
  if (real === models || isInside(models, real)) throw new ToolError(msg('out.outside', { example }));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  return abs;
}

/** A hidden work file beside the final one, so a job that fails leaves no half-written result. */
function partialFor(target) {
  const ext = path.extname(target);
  return path.join(path.dirname(target), `.${path.basename(target, ext)}.${randomBytes(4).toString('hex')}.partial${ext}`);
}

function numbered(target, n) {
  if (n === 1) return target;
  const ext = path.extname(target);
  return path.join(path.dirname(target), `${path.basename(target, ext)}-${n}${ext}`);
}

/** Moves the finished work file to its name without ever replacing a file that is already there. */
export function claim(partial, target) {
  for (let n = 1; n < 10000; n++) {
    const candidate = numbered(target, n);
    try {
      // A hard link fails when the name is taken, which a rename on Windows does not.
      fs.linkSync(partial, candidate);
    } catch (e) {
      if (e.code === 'EEXIST') continue;
      try {
        fs.copyFileSync(partial, candidate, fs.constants.COPYFILE_EXCL);
      } catch (e2) {
        if (e2.code === 'EEXIST') continue;
        throw e2;
      }
    }
    fs.rmSync(partial, { force: true });
    return candidate;
  }
  throw new Error('no free file name');
}

/** Writes a small text file under a free name (name, name-2, name-3...). */
export function writeNew(target, text) {
  for (let n = 1; n < 10000; n++) {
    const candidate = numbered(target, n);
    try {
      fs.writeFileSync(candidate, text, { encoding: 'utf8', flag: 'wx' });
      return candidate;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  throw new Error('no free file name');
}

// ---------------------------------------------------------------------------------------
// Finding the programs
// ---------------------------------------------------------------------------------------
function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function listDir(p) {
  try {
    return fs.readdirSync(p);
  } catch {
    return [];
  }
}

function onPath(name) {
  const exe = IS_WIN ? `${name}.exe` : name;
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const full = path.join(dir.replace(/^"|"$/g, ''), exe);
    if (isFile(full)) return full;
  }
  return null;
}

/** Folders of one WinGet package: %LOCALAPPDATA%\Microsoft\WinGet\Packages\<id>_<source>. */
function wingetPackages(id) {
  const local = process.env.LOCALAPPDATA;
  if (!local) return [];
  const base = path.join(local, 'Microsoft', 'WinGet', 'Packages');
  return listDir(base).filter((d) => d.toLowerCase().startsWith(id.toLowerCase())).map((d) => path.join(base, d));
}

function usualPlaces(name) {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const out = [];
  if (IS_WIN) {
    out.push(path.join(local, 'Microsoft', 'WinGet', 'Links', `${name}.exe`));
    if (name === 'uv') {
      for (const pkg of wingetPackages('astral-sh.uv')) out.push(path.join(pkg, 'uv.exe'));
      out.push(path.join(home, '.local', 'bin', 'uv.exe'), path.join(home, '.cargo', 'bin', 'uv.exe'));
    }
    if (name === 'ffmpeg') {
      for (const id of ['Gyan.FFmpeg', 'BtbN.FFmpeg']) {
        for (const pkg of wingetPackages(id)) {
          out.push(path.join(pkg, 'bin', 'ffmpeg.exe'));
          for (const sub of listDir(pkg)) out.push(path.join(pkg, sub, 'bin', 'ffmpeg.exe'));
        }
      }
      out.push('C:\\ffmpeg\\bin\\ffmpeg.exe', path.join(process.env.ProgramFiles || 'C:\\Program Files', 'ffmpeg', 'bin', 'ffmpeg.exe'));
    }
    if (name === 'ollama') {
      out.push(path.join(local, 'Programs', 'Ollama', 'ollama.exe'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Ollama', 'ollama.exe'));
    }
    out.push(path.join(process.env.ProgramData || 'C:\\ProgramData', 'chocolatey', 'bin', `${name}.exe`), path.join(home, 'scoop', 'shims', `${name}.exe`));
  } else {
    out.push(path.join(home, '.local', 'bin', name), path.join(home, '.cargo', 'bin', name), `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, `/usr/bin/${name}`, `/snap/bin/${name}`);
    if (name === 'ollama') out.push('/Applications/Ollama.app/Contents/Resources/ollama');
  }
  return out;
}

const programCache = new Map();

/** Full path of `uv`, `ffmpeg`, `ffprobe` or `ollama`, or null. The env override wins and is taken as given. */
export function findProgram(name) {
  if (programCache.has(name)) return programCache.get(name);
  let found = null;
  const override = { uv: process.env.KODEBOTS_UV, ffmpeg: process.env.KODEBOTS_FFMPEG }[name];
  if (override) {
    found = isFile(override) ? path.resolve(override) : null;
  } else if (name === 'ffprobe') {
    // Shipped beside ffmpeg in every build we know; never looked for anywhere else.
    const ffmpeg = findProgram('ffmpeg');
    const beside = ffmpeg ? path.join(path.dirname(ffmpeg), IS_WIN ? 'ffprobe.exe' : 'ffprobe') : null;
    found = beside && isFile(beside) ? beside : null;
  } else {
    found = onPath(name) || usualPlaces(name).find(isFile) || null;
  }
  // Only a hit is remembered: a program installed a minute ago must be found on the next call.
  if (found) programCache.set(name, found);
  return found;
}

// ---------------------------------------------------------------------------------------
// Child processes: argument arrays only, a time limit on each, and none left behind
// ---------------------------------------------------------------------------------------
const children = new Set();

function killTree(child) {
  if (!child || child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (IS_WIN) {
      // uv starts Python as a grandchild; only a tree kill reaches it.
      const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
      spawnSync(taskkill, ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 5000 });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

function start(file, args, options = {}) {
  const child = spawn(file, args, {
    windowsHide: true,
    shell: false,
    // Its own process group, so the whole tree can be stopped at once on macOS and Linux.
    detached: !IS_WIN,
    ...options,
  });
  children.add(child);
  child.once('exit', () => children.delete(child));
  child.once('error', () => children.delete(child));
  return child;
}

function killAllChildren() {
  for (const child of [...children]) killTree(child);
  children.clear();
}

function tail(text, max = 2000) {
  return text.length > max ? text.slice(-max) : text;
}

/** Runs a program to the end. Resolves with its exit code and output; rejects on timeout or cancel. */
function run(file, args, { timeoutMs = 60_000, signal, cwd, env, maxOut = 4 * 1024 * 1024, onLine } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ToolError(msg('cancelled')));
    let child;
    try {
      child = start(file, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      return reject(e);
    }
    let stdout = '';
    let stderr = '';
    let lineBuf = '';
    let done = false;
    const finish = (fn) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const timer = setTimeout(() => {
      killTree(child);
      finish(() => reject(new ToolError(msg('timeout', { seconds: Math.round(timeoutMs / 1000) }))));
    }, timeoutMs);
    const onAbort = () => {
      killTree(child);
      finish(() => reject(new ToolError(msg('cancelled'))));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      if (stdout.length < maxOut) stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr = tail(stderr + d, 16000);
      if (onLine) {
        lineBuf += d;
        const lines = lineBuf.split(/\r?\n|\r/);
        lineBuf = lines.pop();
        for (const line of lines) onLine(line);
      }
    });
    child.once('error', (e) => finish(() => reject(e)));
    child.once('close', (code) => finish(() => resolve({ code, stdout, stderr })));
  });
}

// ---------------------------------------------------------------------------------------
// The Python helpers. Each one stays alive between calls so the second call does not pay
// for loading the model again, and leaves when idle.
// ---------------------------------------------------------------------------------------
function uvArgs(script, extra, { offline }) {
  // --offline is what keeps a tool call from ever downloading a package.
  return ['run', ...(offline ? ['--offline'] : []), '--no-project', '--no-env-file', '--quiet', '--script', script, ...extra];
}

function helperEnv() {
  return { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', HF_HUB_OFFLINE: '1', UV_NO_PROGRESS: '1' };
}

class Helper {
  constructor(ability, script, extraArgs) {
    this.ability = ability;
    this.script = script;
    this.extraArgs = extraArgs;
    this.child = null;
    this.ready = null;
    this.queue = Promise.resolve();
    this.nextId = 1;
    this.current = null;
    this.buffer = '';
    this.stderr = '';
    this.idle = null;
  }

  spawn() {
    const uv = findProgram('uv');
    if (!uv) throw new ToolError(msg('need.uv'));
    const cwd = fs.existsSync(modelsDir()) ? modelsDir() : os.tmpdir();
    const child = start(uv, uvArgs(this.script, ['--serve', ...this.extraArgs()], { offline: true }), { cwd, env: helperEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    this.buffer = '';
    this.stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdin.on('error', () => {});
    this.ready = new Promise((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    this.ready.catch(() => {});
    let isReady = false;
    child.stdout.on('data', (d) => {
      this.buffer += d;
      let nl;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        if (!line) continue;
        let obj;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }
        if (obj.event === 'ready') {
          isReady = true;
          this.readyResolve();
        } else if (this.current && obj.id === this.current.id) {
          if ('progress' in obj && !('ok' in obj)) this.current.onProgress?.(obj.progress, obj.total);
          else this.current.resolve(obj);
        }
      }
    });
    child.stderr.on('data', (d) => {
      this.stderr = tail(this.stderr + d, 6000);
    });
    const gone = (why) => {
      if (this.child === child) this.child = null;
      if (!isReady) {
        // The helper never started: its Python packages are not on this computer.
        log(`${this.ability} helper did not start (${why}):`, tail(this.stderr, 1500).trim());
        this.readyReject(new ToolError(prepareMessage(this.ability)));
      }
      if (this.current) {
        log(`${this.ability} helper stopped (${why}):`, tail(this.stderr, 1500).trim());
        this.current.reject(new ToolError(msg('failed', { detail: lastLine(this.stderr) || String(why) })));
      }
    };
    child.once('error', (e) => gone(e.message));
    child.once('exit', (code) => gone(`exit ${code}`));
  }

  /** Sends one job and waits for its answer. Jobs of one helper run one after the other. */
  call(payload, { timeoutMs, signal, onProgress } = {}) {
    const job = this.queue.then(() => this.callNow(payload, { timeoutMs, signal, onProgress }));
    this.queue = job.catch(() => {});
    return job;
  }

  async callNow(payload, { timeoutMs = 600_000, signal, onProgress }) {
    if (signal?.aborted) throw new ToolError(msg('cancelled'));
    clearTimeout(this.idle);
    if (!this.child) this.spawn();
    const child = this.child;
    let timer;
    let onAbort;
    try {
      const answer = await new Promise((resolve, reject) => {
        // A killed helper is forgotten at once, so the next job starts a fresh one.
        const drop = () => {
          if (this.child === child) this.child = null;
          killTree(child);
        };
        timer = setTimeout(() => {
          drop();
          reject(new ToolError(msg('timeout', { seconds: Math.round(timeoutMs / 1000) })));
        }, timeoutMs);
        onAbort = () => {
          drop();
          reject(new ToolError(msg('cancelled')));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        this.ready.then(() => {
          const id = this.nextId++;
          this.current = { id, resolve, reject, onProgress };
          child.stdin.write(`${JSON.stringify({ id, ...payload })}\n`);
        }, reject);
      });
      return answer;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      this.current = null;
      this.idle = setTimeout(() => this.stop(), IDLE_MS);
      this.idle.unref?.();
    }
  }

  stop() {
    const child = this.child;
    if (!child) return;
    this.child = null;
    // Closing its input is the polite way; the helper exits by itself when it sees it.
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    const force = setTimeout(() => killTree(child), 3000);
    force.unref?.();
    child.once('exit', () => clearTimeout(force));
  }
}

function lastLine(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1].slice(0, 300) : '';
}

const speaker = new Helper('speak', SPEAK_SCRIPT, () => ['--model', path.join(kokoroDir(), KOKORO_FILES[0].name), '--voices', path.join(kokoroDir(), KOKORO_FILES[1].name)]);
const listener = new Helper('transcribe', TRANSCRIBE_SCRIPT, () => ['--model', whisperDir()]);

// ---------------------------------------------------------------------------------------
// What is ready
// ---------------------------------------------------------------------------------------
function fileState(dir, files) {
  return files.map((f) => {
    const full = path.join(dir, f.name);
    let have = 0;
    let present = false;
    try {
      present = fs.statSync(full).size === f.bytes;
    } catch {
      /* missing */
    }
    if (!present) {
      try {
        have = Math.min(f.bytes, fs.statSync(`${full}.partial`).size);
      } catch {
        /* nothing started */
      }
    }
    return { id: f.name, bytes: f.bytes, present, remaining: present ? 0 : f.bytes - have };
  });
}

const packagesOk = new Map();

/** True when the helper's Python packages are installed. Runs the helper offline with --check. */
async function packagesReady(ability, { fresh = false } = {}) {
  const cached = packagesOk.get(ability);
  if (!fresh && cached && (cached.ok || Date.now() - cached.at < 30_000)) return cached.ok;
  const uv = findProgram('uv');
  let ok = false;
  if (uv) {
    const script = ability === 'speak' ? SPEAK_SCRIPT : TRANSCRIBE_SCRIPT;
    try {
      const res = await run(uv, uvArgs(script, ['--check'], { offline: true }), { timeoutMs: 90_000, cwd: os.tmpdir(), env: helperEnv() });
      ok = res.code === 0 && /"ok":\s*true/.test(res.stdout);
    } catch {
      ok = false;
    }
  }
  packagesOk.set(ability, { ok, at: Date.now() });
  return ok;
}

export function ollamaUrl() {
  return String(process.env.KODEBOTS_OLLAMA_URL || OLLAMA_DEFAULT_URL).replace(/\/+$/, '');
}

/** Images only ever go to an Ollama on this computer. */
function ollamaIsLocal() {
  try {
    const u = new URL(ollamaUrl());
    return (u.protocol === 'http:' || u.protocol === 'https:') && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

async function ollamaGet(route, { timeoutMs = 2500, signal } = {}) {
  const res = await fetch(`${ollamaUrl()}${route}`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function ollamaVersion() {
  if (!ollamaIsLocal()) return null;
  try {
    const json = await ollamaGet('/api/version');
    return typeof json.version === 'string' ? json.version : 'unknown';
  } catch {
    return null;
  }
}

async function ollamaHasModel(signal) {
  const json = await ollamaGet('/api/tags', { timeoutMs: 8000, signal });
  return Array.isArray(json.models) && json.models.some((m) => m && (m.name === VISION_MODEL || m.model === VISION_MODEL));
}

let ollamaChild = null;

/** Makes sure Ollama answers. Starts it when it is installed but closed, and stops it again on exit. */
async function ensureOllama() {
  if (!ollamaIsLocal()) throw new ToolError(msg('ollama.remote'));
  if (await ollamaVersion()) return;
  const bin = findProgram('ollama');
  if (!bin) throw new ToolError(msg('need.ollama'));
  // With a custom address we cannot know how to start it there.
  if (process.env.KODEBOTS_OLLAMA_URL) throw new ToolError(msg('ollama.down'));
  if (!ollamaChild || ollamaChild.exitCode !== null) {
    log('starting ollama serve');
    ollamaChild = start(bin, ['serve'], { stdio: 'ignore' });
    ollamaChild.once('error', () => {});
  }
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await ollamaVersion()) return;
  }
  throw new ToolError(msg('ollama.down'));
}

function prepareMessage(ability) {
  if (ability === 'speak') return msg('prepare.speak', { size: humanSize(KOKORO_FILES.reduce((n, f) => n + f.bytes, 0) + PACKAGES_BYTES.speak) });
  if (ability === 'transcribe') return msg('prepare.transcribe', { size: humanSize(WHISPER_FILES.reduce((n, f) => n + f.bytes, 0) + PACKAGES_BYTES.transcribe) });
  return msg('prepare.vision', { size: humanSize(VISION_BYTES) });
}

/** The full picture: programs found, what each ability still needs and how much is left to download. */
export async function getStatus() {
  const uv = findProgram('uv');
  const ffmpeg = findProgram('ffmpeg');
  const ollamaBin = findProgram('ollama');
  const [speakPkgs, transcribePkgs, version] = await Promise.all([packagesReady('speak'), packagesReady('transcribe'), ollamaVersion()]);
  let visionModel = false;
  if (version) {
    try {
      visionModel = await ollamaHasModel();
    } catch {
      visionModel = false;
    }
  }

  const pythonAbility = (ability, dir, files, pkgs, extra) => {
    const items = [{ id: 'packages', bytes: PACKAGES_BYTES[ability], approx: true, present: pkgs, remaining: pkgs ? 0 : PACKAGES_BYTES[ability] }, ...fileState(dir, files)];
    const missing = [];
    if (!uv) missing.push('uv');
    if (!pkgs) missing.push('packages');
    if (items.slice(1).some((i) => !i.present)) missing.push('model');
    const ready = missing.length === 0;
    return {
      ready,
      setup: ability,
      missing,
      message: ready ? msg(`ok.${ability}`) : !uv ? msg('need.uv') : prepareMessage(ability),
      downloadBytes: items.reduce((n, i) => n + i.remaining, 0),
      items,
      ...extra,
    };
  };

  const visionMissing = [];
  if (!ollamaIsLocal()) visionMissing.push('ollama_remote');
  else if (!version && !ollamaBin) visionMissing.push('ollama');
  else if (!version) visionMissing.push('ollama_not_running');
  if (!visionModel && version) visionMissing.push('model');
  // Closed but installed: a tool call opens it, so only the model decides. We cannot see the
  // model list while it is closed, and say so instead of guessing.
  const visionReady = Boolean(version) && visionModel;
  const visionMessage = visionReady
    ? msg('ok.describe_image')
    : !ollamaIsLocal()
      ? msg('ollama.remote')
      : !version && !ollamaBin
        ? msg('need.ollama')
        : !version
          ? msg('ollama.down')
          : prepareMessage('vision');

  return {
    ok: true,
    locale: currentLocale(),
    home: dataHome(),
    models: modelsDir(),
    programs: {
      uv: { found: Boolean(uv), path: uv },
      ffmpeg: { found: Boolean(ffmpeg), path: ffmpeg },
      ollama: { found: Boolean(ollamaBin), path: ollamaBin, url: ollamaUrl(), running: Boolean(version), version },
    },
    abilities: {
      speak: pythonAbility('speak', kokoroDir(), KOKORO_FILES, speakPkgs, {
        engine: 'Kokoro v1.0 (kokoro-onnx)',
        voices: { pt: VOICES.pt[0], en: VOICES.en[0], es: VOICES.es[0] },
        formats: ffmpeg ? ['.wav', '.mp3'] : ['.wav'],
      }),
      transcribe: pythonAbility('transcribe', whisperDir(), WHISPER_FILES, transcribePkgs, { engine: 'Whisper small (faster-whisper, CPU int8)' }),
      describe_image: {
        ready: visionReady,
        setup: 'vision',
        missing: visionMissing,
        message: visionMessage,
        downloadBytes: visionReady ? 0 : VISION_BYTES,
        items: [{ id: VISION_MODEL, bytes: VISION_BYTES, present: visionReady, remaining: visionReady ? 0 : VISION_BYTES }],
        engine: `${VISION_MODEL} (Ollama)`,
      },
      make_video: {
        ready: Boolean(ffmpeg),
        setup: null,
        missing: ffmpeg ? [] : ['ffmpeg'],
        message: ffmpeg ? msg('ok.make_video') : msg('need.ffmpeg'),
        downloadBytes: 0,
        items: [],
        engine: 'FFmpeg',
      },
    },
  };
}

export function statusText(status) {
  const lines = [msg('status.title'), ''];
  for (const key of ['speak', 'transcribe', 'describe_image', 'make_video']) {
    const a = status.abilities[key];
    lines.push(`- ${msg(`ability.${key}`)}: ${a.ready ? msg('status.ready') : msg('status.notready')}. ${a.ready ? '' : a.message}`.trim());
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------
// speak
// ---------------------------------------------------------------------------------------

/** Cuts a text into pieces of whole sentences, so a long text is spoken and written bit by bit. */
export function splitSentences(text, max = MAX_CHUNK) {
  const clean = String(text).replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return [];
  let sentences = clean.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  // "Sr. João" and "Dr. Lee" are one sentence: a short abbreviation never ends a piece.
  const merged = [];
  for (const s of sentences) {
    const prev = merged[merged.length - 1];
    if (prev && /(^|\s)\p{L}{1,3}\.$/u.test(prev)) merged[merged.length - 1] = `${prev} ${s}`;
    else merged.push(s);
  }
  sentences = merged.flatMap((s) => (s.length <= max ? [s] : breakLong(s, max)));
  const chunks = [];
  let current = '';
  for (const s of sentences) {
    if (!current) current = s;
    else if (current.length + 1 + s.length <= max) current += ` ${s}`;
    else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function breakLong(sentence, max) {
  // First at commas and the like, then between words, then anywhere.
  const out = [];
  let rest = sentence;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '), window.lastIndexOf(': '));
    if (cut < max * 0.4) cut = window.lastIndexOf(' ');
    if (cut < max * 0.4) cut = max - 1;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

const LANGUAGE_NAMES = {
  portuguese: 'pt', portugues: 'pt', português: 'pt', brazilian: 'pt',
  english: 'en', ingles: 'en', inglês: 'en', inglés: 'en',
  spanish: 'es', espanol: 'es', español: 'es', espanhol: 'es',
};

/** "pt", "pt-BR", "PT_br" or "Portuguese" all mean "pt". Null when it does not look like a language. */
export function languageCode(raw) {
  const v = String(raw).trim().toLowerCase();
  if (LANGUAGE_NAMES[v]) return LANGUAGE_NAMES[v];
  const m = /^([a-z]{2})(?:[-_][a-z0-9]{2,4})?$/.exec(v);
  return m ? m[1] : null;
}

function langArg(args, { fallback }) {
  const raw = textArg(args, 'language', { max: 20 });
  if (raw === undefined) return fallback;
  const code = languageCode(raw);
  if (!LANGS.includes(code)) throw new ToolError(msg('lang.unknown'));
  return code;
}

function requireModel(ability) {
  if (!findProgram('uv')) throw new ToolError(msg('need.uv'));
  const state = ability === 'speak' ? fileState(kokoroDir(), KOKORO_FILES) : fileState(whisperDir(), WHISPER_FILES);
  if (state.some((f) => !f.present)) throw new ToolError(prepareMessage(ability));
}

async function toolSpeak(args, ctx) {
  const text = textArg(args, 'text', { required: true, max: 1_000_000 });
  const outName = textArg(args, 'output', { required: true, max: 500 });
  const lang = langArg(args, { fallback: currentLocale() });
  const voice = textArg(args, 'voice', { max: 40 }) ?? VOICES[lang][0];
  const speed = numberArg(args, 'speed', { min: 0.5, max: 2, fallback: 1 });
  if (!Object.values(VOICES).flat().includes(voice)) throw new ToolError(msg('voice.unknown', { voice, list: VOICES[lang].join(', ') }));
  if (text.length > MAX_TEXT) throw new ToolError(msg('text.long', { count: text.length, max: MAX_TEXT }));
  const chunks = splitSentences(text);
  if (!chunks.length) throw new ToolError(msg('text.empty'));
  const target = resolveOutput(outName, AUDIO_OUT);
  const wantsMp3 = path.extname(target).toLowerCase() === '.mp3';
  const ffmpeg = findProgram('ffmpeg');
  if (wantsMp3 && !ffmpeg) throw new ToolError(msg('mp3.ffmpeg'));
  requireModel('speak');

  const wav = partialFor(wantsMp3 ? target.replace(/\.mp3$/i, '.wav') : target);
  let mp3 = null;
  try {
    const res = await speaker.call(
      { op: 'speak', chunks, voice, lang, speed, out: wav },
      { timeoutMs: 180_000 + chunks.length * 60_000, signal: ctx.signal, onProgress: (done, total) => ctx.progress(done, total) },
    );
    if (!res.ok) {
      if (res.kind === 'voice') throw new ToolError(msg('voice.unknown', { voice, list: VOICES[lang].join(', ') }));
      if (res.kind === 'empty') throw new ToolError(msg('unspeakable'));
      throw new ToolError(msg('failed', { detail: res.error }));
    }
    let saved;
    if (wantsMp3) {
      mp3 = partialFor(target);
      const conv = await run(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', wav, '-vn', '-c:a', 'libmp3lame', '-q:a', '4', mp3], { timeoutMs: 300_000, signal: ctx.signal });
      if (conv.code !== 0) throw new ToolError(msg('failed', { detail: lastLine(conv.stderr) }));
      saved = claim(mp3, target);
    } else {
      saved = claim(wav, target);
    }
    return msg('speak.done', { path: saved, seconds: res.seconds.toFixed(1), voice, lang });
  } finally {
    fs.rmSync(wav, { force: true });
    if (mp3) fs.rmSync(mp3, { force: true });
  }
}

// ---------------------------------------------------------------------------------------
// transcribe
// ---------------------------------------------------------------------------------------
function srtTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function toSrt(segments) {
  return segments.map((s, i) => `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${s.text}\n`).join('\n');
}

async function toolTranscribe(args, ctx) {
  const fileName = textArg(args, 'file', { required: true, max: 1000 });
  const outName = textArg(args, 'output', { max: 500 });
  const raw = textArg(args, 'language', { max: 20 });
  // Whisper knows many languages; anything that looks like a language code is passed on.
  const language = raw === undefined || /^auto/i.test(raw) ? null : languageCode(raw);
  if (raw !== undefined && !/^auto/i.test(raw) && language === null) throw new ToolError(msg('lang.code'));
  const file = resolveInput(fileName, MEDIA_IN);
  const target = outName === undefined ? null : resolveOutput(outName, TEXT_OUT);
  requireModel('transcribe');

  const size = fs.statSync(file).size;
  // Generous: a slow computer transcribes at about the speed of the recording.
  const timeoutMs = Math.min(4 * 3_600_000, 300_000 + Math.round(size / 1e6) * 60_000);
  const res = await listener.call({ op: 'transcribe', file, language }, { timeoutMs, signal: ctx.signal, onProgress: (done, total) => ctx.progress(done, total) });
  if (!res.ok) {
    if (res.kind === 'decode') throw new ToolError(msg('decode', { path: fileName }));
    if (/language/i.test(String(res.error)) && /ValueError/.test(String(res.error))) throw new ToolError(msg('lang.code'));
    throw new ToolError(msg('failed', { detail: res.error }));
  }
  const segments = res.segments ?? [];
  if (!segments.length) throw new ToolError(msg('nosound'));
  const text = segments.map((s) => s.text).join(' ').replace(/\s+/g, ' ').trim();
  const srt = target !== null && path.extname(target).toLowerCase() === '.srt';
  const lines = [msg('transcribe.head', { lang: res.language, seconds: Number(res.duration).toFixed(1) })];
  if (target !== null) lines.push(msg('transcribe.saved', { path: writeNew(target, srt ? toSrt(segments) : `${text}\n`) }));
  let body = srt ? segments.map((s) => `[${srtTime(s.start)} --> ${srtTime(s.end)}] ${s.text}`).join('\n') : text;
  if (body.length > MAX_REPLY_CHARS) body = `${body.slice(0, MAX_REPLY_CHARS)}\n${target === null ? msg('transcribe.cut') : '…'}`;
  lines.push('', body);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------
// describe_image
// ---------------------------------------------------------------------------------------
function imageKind(bytes) {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length > 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (bytes.length > 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp';
  return null;
}

async function toolDescribe(args, ctx) {
  const fileName = textArg(args, 'file', { required: true, max: 1000 });
  const question = textArg(args, 'question', { max: 2000 }) ?? msg('describe.default');
  const file = resolveInput(fileName, IMAGE_IN);
  const size = fs.statSync(file).size;
  if (size > MAX_IMAGE_BYTES) throw new ToolError(msg('file.big', { path: fileName, size: humanSize(size), max: humanSize(MAX_IMAGE_BYTES) }));
  let bytes = fs.readFileSync(file);
  const kind = imageKind(bytes);
  if (!kind) throw new ToolError(msg('file.notimage', { path: fileName }));

  await ensureOllama();
  let hasModel;
  try {
    hasModel = await ollamaHasModel(ctx.signal);
  } catch {
    throw new ToolError(msg('ollama.down'));
  }
  // Never pulled from here: a download is the owner's decision.
  if (!hasModel) throw new ToolError(prepareMessage('vision'));

  if (kind !== 'png' && kind !== 'jpeg') {
    // Ollama documents PNG and JPEG; other kinds are converted first.
    const ffmpeg = findProgram('ffmpeg');
    if (!ffmpeg) throw new ToolError(msg('file.kind', { path: fileName, list: '.png, .jpg' }));
    const tmp = path.join(os.tmpdir(), `kodebots-media-${randomBytes(6).toString('hex')}.png`);
    try {
      const conv = await run(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', file, '-frames:v', '1', tmp], { timeoutMs: 60_000, signal: ctx.signal });
      if (conv.code !== 0) throw new ToolError(msg('file.notimage', { path: fileName }));
      bytes = fs.readFileSync(tmp);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  const timeoutMs = 600_000;
  let res;
  try {
    res = await fetch(`${ollamaUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: VISION_MODEL,
        stream: false,
        keep_alive: '5m',
        options: { temperature: 0.2, num_predict: 800 },
        messages: [
          { role: 'system', content: msg('describe.system') },
          { role: 'user', content: question, images: [bytes.toString('base64')] },
        ],
      }),
      signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(timeoutMs)]),
    });
  } catch (e) {
    if (ctx.signal.aborted) throw new ToolError(msg('cancelled'));
    if (e?.name === 'TimeoutError') throw new ToolError(msg('timeout', { seconds: timeoutMs / 1000 }));
    throw new ToolError(msg('ollama.down'));
  }
  const raw = await res.text();
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch {
    /* not JSON */
  }
  if (!res.ok || !json) throw new ToolError(msg('failed', { detail: String(json?.error ?? `HTTP ${res.status}`).slice(0, 300) }));
  const answer = String(json.message?.content ?? '').trim();
  if (!answer) throw new ToolError(msg('failed', { detail: 'empty answer' }));
  return answer;
}

// ---------------------------------------------------------------------------------------
// make_video
// ---------------------------------------------------------------------------------------

/**
 * Seconds on screen for each image. Images without a time share what is left of the
 * narration; with no narration they get `fallback`. The last image waits for the narration to end.
 */
export function planDurations(items, audioSeconds, fallback = 3) {
  const fixedSum = items.reduce((n, i) => n + (i.seconds ?? 0), 0);
  const free = items.filter((i) => i.seconds == null).length;
  let secs;
  if (audioSeconds == null) {
    secs = items.map((i) => i.seconds ?? fallback);
  } else {
    const each = free ? Math.max(0.5, (audioSeconds - fixedSum) / free) : 0;
    secs = items.map((i) => i.seconds ?? each);
    const total = secs.reduce((a, b) => a + b, 0);
    if (total < audioSeconds) secs[secs.length - 1] += audioSeconds - total;
  }
  return secs.map((s) => Math.round(s * 1000) / 1000);
}

const encoderCache = new Map();

async function ffmpegEncoders(ffmpeg) {
  if (!encoderCache.has(ffmpeg)) {
    const res = await run(ffmpeg, ['-hide_banner', '-encoders'], { timeoutMs: 30_000 });
    encoderCache.set(ffmpeg, new Set([...res.stdout.matchAll(/^\s*[VAS][\w.]{5}\s+(\S+)/gm)].map((m) => m[1])));
  }
  return encoderCache.get(ffmpeg);
}

/** Length of an audio or video file in seconds, or null when FFmpeg cannot tell. */
async function mediaSeconds(ffmpeg, file, signal) {
  const ffprobe = findProgram('ffprobe');
  if (ffprobe) {
    const res = await run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], { timeoutMs: 60_000, signal });
    const n = Number.parseFloat(res.stdout);
    if (res.code === 0 && Number.isFinite(n) && n > 0) return n;
  }
  // Without ffprobe, FFmpeg prints the length while complaining that no output was given.
  const res = await run(ffmpeg, ['-hide_banner', '-nostdin', '-i', file], { timeoutMs: 60_000, signal });
  const m = /Duration:\s*(\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(res.stderr);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

const IMAGE_DECODER = { png: 'png', jpeg: 'mjpeg', webp: 'webp', bmp: 'bmp' };

/**
 * FFmpeg input options for one still image. Naming the reader and the decoder ourselves means a
 * "%" in a file name is just a character (not a numbering pattern) and a wrong ending cannot mislead it.
 */
function imageInput(item) {
  return ['-f', 'image2', '-pattern_type', 'none', '-c:v', IMAGE_DECODER[item.kind]];
}

async function toolVideo(args, ctx) {
  const outName = textArg(args, 'output', { required: true, max: 500 });
  const orientation = textArg(args, 'orientation', { max: 20 }) ?? 'vertical';
  if (!['vertical', 'horizontal'].includes(orientation)) throw new ToolError(msg('orientation'));
  const fallback = numberArg(args, 'seconds_per_image', { min: 0.5, max: 600, fallback: 3 });
  const list = args.images;
  if (!Array.isArray(list) || !list.length) throw new ToolError(msg('images.empty'));
  if (list.length > MAX_IMAGES) throw new ToolError(msg('images.many', { count: list.length, max: MAX_IMAGES }));
  const items = list.map((entry) => {
    const obj = typeof entry === 'string' ? { file: entry } : entry && typeof entry === 'object' ? entry : {};
    const name = textArg(obj, 'file', { required: true, max: 1000 });
    return { file: resolveInput(name, IMAGE_IN), seconds: numberArg(obj, 'seconds', { min: 0.2, max: 600, fallback: null }) };
  });
  for (const item of items) {
    const fd = fs.openSync(item.file, 'r');
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    // What the file really is decides how it is read, not what its name ends in.
    item.kind = imageKind(head);
    if (!item.kind) throw new ToolError(msg('file.notimage', { path: item.file }));
  }
  const audioName = textArg(args, 'audio', { max: 1000 });
  const audio = audioName === undefined ? null : resolveInput(audioName, AUDIO_IN);
  const target = resolveOutput(outName, VIDEO_OUT);
  const ffmpeg = findProgram('ffmpeg');
  if (!ffmpeg) throw new ToolError(msg('need.ffmpeg'));

  let audioSeconds = null;
  if (audio) {
    audioSeconds = await mediaSeconds(ffmpeg, audio, ctx.signal);
    if (audioSeconds === null) throw new ToolError(msg('decode', { path: audioName }));
  }
  const secs = planDurations(items, audioSeconds, fallback);
  const total = Math.round(secs.reduce((a, b) => a + b, 0) * 1000) / 1000;
  if (total > MAX_VIDEO_SECONDS) throw new ToolError(msg('video.long', { seconds: Math.round(total), max: MAX_VIDEO_SECONDS }));
  const [w, h] = orientation === 'vertical' ? [1080, 1920] : [1920, 1080];

  const encoders = await ffmpegEncoders(ffmpeg);
  // H.264 plays everywhere; the others are only for FFmpeg builds that ship without libx264.
  const video = encoders.has('libx264')
    ? ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-crf', '20']
    : encoders.has('libopenh264')
      ? ['-c:v', 'libopenh264', '-b:v', '4M']
      : encoders.has('h264_mf')
        ? ['-c:v', 'h264_mf', '-b:v', '4M']
        : ['-c:v', 'mpeg4', '-q:v', '4'];

  // -xerror: a damaged image stops the job at once instead of looping until the time limit.
  const cmd = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-xerror', '-y'];
  items.forEach((item, i) => {
    cmd.push(...imageInput(item), '-loop', '1', '-framerate', String(FPS), '-t', secs[i].toFixed(3), '-i', item.file);
  });
  if (audio) cmd.push('-i', audio);
  // out_range=tv: JPEGs carry full-range colour, which would turn the video into "yuvj420p" and trip some players.
  const fit = `scale=${w}:${h}:force_original_aspect_ratio=decrease:out_range=tv,format=yuv420p,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS}`;
  let graph = items.map((_, i) => `[${i}:v]${fit}[v${i}]`).join(';');
  graph += `;${items.map((_, i) => `[v${i}]`).join('')}concat=n=${items.length}:v=1:a=0[v]`;
  // apad: when the images run longer than the narration, the rest is silence, not a cut.
  if (audio) graph += `;[${items.length}:a]aresample=48000,apad[a]`;
  cmd.push('-filter_complex', graph, '-map', '[v]');
  if (audio) cmd.push('-map', '[a]', '-c:a', 'aac', '-b:a', '160k', '-ac', '2');
  const partial = partialFor(target);
  cmd.push(...video, '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', String(FPS), '-t', total.toFixed(3), '-movflags', '+faststart', partial);

  try {
    const res = await run(ffmpeg, cmd, { timeoutMs: Math.min(3_600_000, 120_000 + total * 20_000), signal: ctx.signal });
    if (res.code !== 0) {
      // Say which image is the damaged one, when that is the reason.
      for (const item of items) {
        const probe = await run(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-xerror', ...imageInput(item), '-i', item.file, '-frames:v', '1', '-f', 'null', '-'], { timeoutMs: 30_000, signal: ctx.signal });
        if (probe.code !== 0) throw new ToolError(msg('file.notimage', { path: item.file }));
      }
      log('ffmpeg failed:', tail(res.stderr, 1500).trim());
      throw new ToolError(msg('failed', { detail: lastLine(res.stderr) }));
    }
    const saved = claim(partial, target);
    return msg('video.done', { path: saved, seconds: total.toFixed(1), width: w, height: h, count: items.length, sound: audio ? msg('yes') : msg('no') });
  } finally {
    fs.rmSync(partial, { force: true });
  }
}

// ---------------------------------------------------------------------------------------
// The tools as the model sees them. Owners read these descriptions in Settings, so they are plain.
// ---------------------------------------------------------------------------------------
const LANG_SCHEMA = { type: 'string', enum: LANGS, description: 'Language of the text: pt (Brazilian Portuguese), en (English) or es (Spanish).' };

export const TOOLS = [
  {
    name: 'speak',
    title: 'Read a text aloud',
    description:
      'Turns a text into a spoken audio file with a natural voice, on this computer (nothing is sent to the internet). ' +
      'Use it for narration, voice messages and the audio of a video. Portuguese, English and Spanish. ' +
      'Returns the path of the saved file and its duration in seconds.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: `The text to read aloud, up to ${MAX_TEXT} characters. Write numbers and abbreviations the way they should be spoken.` },
        output: { type: 'string', description: 'Name of the audio file to save, inside the working folder, ending in .wav or .mp3. Example: "narracao.mp3". An existing file is never replaced; a number is added to the name.' },
        language: { ...LANG_SCHEMA, description: `${LANG_SCHEMA.description} Defaults to the owner's language.` },
        voice: { type: 'string', description: `Optional voice. Portuguese: ${VOICES.pt.join(', ')}. Spanish: ${VOICES.es.join(', ')}. English: ${VOICES.en.slice(0, 6).join(', ')} and others. Names starting with f are female, with m are male.` },
        speed: { type: 'number', minimum: 0.5, maximum: 2, description: 'Optional speaking speed, from 0.5 (slow) to 2 (fast). Default 1.' },
      },
      required: ['text', 'output'],
      additionalProperties: false,
    },
    annotations: { title: 'Read a text aloud', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: toolSpeak,
  },
  {
    name: 'transcribe',
    title: 'Write down what is said in an audio or video',
    description:
      'Turns the speech in an audio or video file into text, on this computer (nothing is sent to the internet). ' +
      'Use it for voice messages, recorded calls, meetings and videos. Returns the text and the language it found; ' +
      'save it as .srt to get subtitles with times.',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'The audio or video file (mp3, wav, m4a, ogg, opus, flac, mp4, mov, webm, mkv and similar). A name inside the working folder or a full path.' },
        language: { type: 'string', description: 'Optional two-letter language of the speech, for example pt, en or es. Leave it out to detect it automatically.' },
        output: { type: 'string', description: 'Optional name of a file to save the result, inside the working folder: .txt for plain text, .srt for subtitles with times.' },
      },
      required: ['file'],
      additionalProperties: false,
    },
    annotations: { title: 'Write down what is said in an audio or video', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: toolTranscribe,
  },
  {
    name: 'describe_image',
    title: 'Look at an image and describe it',
    description:
      'Looks at an image file and says what is in it, including any text written on it, on this computer (nothing is sent to the internet). ' +
      'Use it to check a screenshot, read a photo of a document or product, or answer a question about a picture. ' +
      "Answers in the owner's language.",
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'The image file (png, jpg, webp or bmp). A name inside the working folder or a full path.' },
        question: { type: 'string', description: 'Optional question about the image, for example "What is the total on this receipt?". Without it, the image is described in general.' },
      },
      required: ['file'],
      additionalProperties: false,
    },
    annotations: { title: 'Look at an image and describe it', readOnlyHint: true, openWorldHint: false },
    run: toolDescribe,
  },
  {
    name: 'make_video',
    title: 'Make a video from images and narration',
    description:
      'Joins one or more images, in order, into an .mp4 video, with an optional audio file as the sound, on this computer. ' +
      'Use it to turn screenshots plus a narration into a video that shows what was done, or photos into a short clip. ' +
      'Images are fitted without cutting (black bars fill the rest). With audio and no times, the images share the length of the audio equally. ' +
      'Returns the path of the saved video and its duration.',
    inputSchema: {
      type: 'object',
      properties: {
        images: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_IMAGES,
          description: 'The images in the order they appear.',
          items: {
            type: 'object',
            properties: {
              file: { type: 'string', description: 'The image file (png, jpg, webp or bmp). A name inside the working folder or a full path.' },
              seconds: { type: 'number', minimum: 0.2, maximum: 600, description: 'Optional seconds this image stays on screen. Without it, the time is shared equally.' },
            },
            required: ['file'],
            additionalProperties: false,
          },
        },
        audio: { type: 'string', description: 'Optional audio file to use as the sound, for example a narration made with speak. The video lasts at least as long as the audio.' },
        output: { type: 'string', description: 'Name of the video file to save, inside the working folder, ending in .mp4. An existing file is never replaced; a number is added to the name.' },
        orientation: { type: 'string', enum: ['vertical', 'horizontal'], description: 'vertical (1080x1920, for phones, Reels and Shorts; the default) or horizontal (1920x1080).' },
        seconds_per_image: { type: 'number', minimum: 0.5, maximum: 600, description: 'Seconds for each image when there is no audio and no time on the image. Default 3.' },
      },
      required: ['images', 'output'],
      additionalProperties: false,
    },
    annotations: { title: 'Make a video from images and narration', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: toolVideo,
  },
  {
    name: 'status',
    title: 'Check what the local studio can do',
    description:
      'Says which of the four abilities (voice, transcription, images, video) are ready on this computer and, for the ones that are not, what the owner has to do. ' +
      'Call it when another tool of this studio says something is not ready.',
    inputSchema: { type: 'object', additionalProperties: false },
    annotations: { title: 'Check what the local studio can do', readOnlyHint: true, openWorldHint: false },
    run: async () => statusText(await getStatus()),
  },
];

const INSTRUCTIONS =
  'Local media studio of KodeBots: speak (text to audio), transcribe (audio or video to text), describe_image (look at a picture) and make_video (images plus narration to an mp4). ' +
  'Everything runs on this computer. Files are read from and saved to the working folder. If a tool answers that something is not ready, tell the owner what it said; do not try to install anything yourself.';

function publicTool(tool) {
  const { run: _run, ...rest } = tool;
  return rest;
}

// ---------------------------------------------------------------------------------------
// MCP over stdio
// ---------------------------------------------------------------------------------------
function serve() {
  let legacy = false; // set by `initialize`: from then on requests without `_meta` are legacy ones
  const inflight = new Map();
  let closing = false;

  const send = (obj) => {
    // JSON.stringify never emits a raw newline, so one message is always one line.
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  };
  const fail = (id, code, message, data) => {
    const error = data === undefined ? { code, message } : { code, message, data };
    send(id === undefined ? { jsonrpc: '2.0', error } : { jsonrpc: '2.0', id, error });
  };

  const handle = async (m) => {
    if (m === null || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0') return fail(undefined, E_REQUEST, 'Invalid request: expected one JSON-RPC 2.0 object per line');
    const hasId = typeof m.id === 'string' || (typeof m.id === 'number' && Number.isInteger(m.id));
    if (typeof m.method !== 'string') {
      // A response from the client: this server never asks anything, so there is nothing to match.
      if ('result' in m || 'error' in m) return undefined;
      return fail(hasId ? m.id : undefined, E_REQUEST, 'Invalid request: no method');
    }
    if (!('id' in m)) return notification(m);
    if (!hasId) return fail(undefined, E_REQUEST, 'Invalid request: id must be a string or an integer');
    if (m.params !== undefined && (m.params === null || typeof m.params !== 'object' || Array.isArray(m.params))) return fail(m.id, E_PARAMS, 'Invalid params: expected an object');
    if (inflight.has(m.id)) return fail(m.id, E_REQUEST, 'Invalid request: this id is still in use');
    return request(m.id, m.method, m.params ?? {});
  };

  const notification = (m) => {
    if (m.method === 'notifications/cancelled') {
      const job = inflight.get(m.params?.requestId);
      if (job) {
        job.cancelled = true;
        job.controller.abort();
      }
    }
    // notifications/initialized and anything unknown need no action.
  };

  const request = async (id, method, params) => {
    const meta = params._meta && typeof params._meta === 'object' ? params._meta : {};
    const asked = meta[META_VERSION];
    let modern = false;
    if (method === 'initialize') {
      const want = params.protocolVersion;
      if (typeof want !== 'string') return fail(id, E_PARAMS, 'Invalid params: protocolVersion is required', { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS] });
      legacy = true;
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          // The same version when we speak it, otherwise the newest handshake version we do.
          protocolVersion: LEGACY_VERSIONS.includes(want) ? want : LEGACY_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      });
    }
    if (asked !== undefined) {
      if (!MODERN_VERSIONS.includes(asked)) {
        return fail(id, E_VERSION, 'Unsupported protocol version', { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], requested: String(asked) });
      }
      if (meta[META_CLIENT_CAPS] === null || typeof meta[META_CLIENT_CAPS] !== 'object') return fail(id, E_PARAMS, `Invalid params: _meta["${META_CLIENT_CAPS}"] is required`);
      modern = true;
    } else if (!legacy && method !== 'ping') {
      return fail(id, E_PARAMS, `Invalid params: send _meta["${META_VERSION}"] with every request, or open with initialize`, { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS] });
    }
    const ok = (result) => send({ jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', ...result, _meta: { [META_SERVER_INFO]: SERVER_INFO } } : result });

    if (method === 'ping') return ok({});
    if (method === 'server/discover') {
      return ok({ supportedVersions: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], capabilities: { tools: { listChanged: false } }, instructions: INSTRUCTIONS, ttlMs: 3_600_000, cacheScope: 'public' });
    }
    if (method === 'tools/list') {
      const tools = TOOLS.map(publicTool);
      return ok(modern ? { tools, ttlMs: 3_600_000, cacheScope: 'public' } : { tools });
    }
    if (method !== 'tools/call') return fail(id, E_METHOD, `Method not found: ${method}`);

    const tool = TOOLS.find((t) => t.name === params.name);
    if (typeof params.name !== 'string' || !tool) return fail(id, E_PARAMS, `Unknown tool: ${String(params.name).slice(0, 80)}`);
    const args = params.arguments ?? {};
    if (args === null || typeof args !== 'object' || Array.isArray(args)) return fail(id, E_PARAMS, 'Invalid params: arguments must be an object');

    const job = { controller: new AbortController(), cancelled: false };
    inflight.set(id, job);
    const token = meta.progressToken;
    let lastProgress = 0;
    let lastSent = 0;
    const progress = (done, total) => {
      // Only when the client asked for it, at most once a second, and always going up.
      if (typeof token !== 'string' && typeof token !== 'number') return;
      if (job.cancelled || typeof done !== 'number' || done <= lastProgress || Date.now() - lastSent < 1000) return;
      lastProgress = done;
      lastSent = Date.now();
      send({ jsonrpc: '2.0', method: 'notifications/progress', params: typeof total === 'number' ? { progressToken: token, progress: done, total } : { progressToken: token, progress: done } });
    };
    let text;
    let isError = false;
    try {
      text = await tool.run(args, { signal: job.controller.signal, progress });
    } catch (e) {
      isError = true;
      if (e instanceof ToolError) text = e.message;
      else {
        log(`${tool.name} failed:`, e?.stack || String(e));
        text = msg('failed', { detail: String(e?.message || e).slice(0, 300) });
      }
    } finally {
      inflight.delete(id);
    }
    // A cancelled request gets no answer at all.
    if (job.cancelled) return undefined;
    return ok({ content: [{ type: 'text', text }], isError });
  };

  const shutdown = (code, { flush = true } = {}) => {
    if (closing) return;
    closing = true;
    for (const job of inflight.values()) job.controller.abort();
    speaker.stop();
    listener.stop();
    killAllChildren();
    if (flush) exitFlushed(code);
    else process.exit(code);
  };

  let buffer = '';
  const pending = new Set();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (!line.trim()) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        fail(undefined, E_PARSE, 'Parse error: this line is not JSON');
        continue;
      }
      // An async function runs up to its first wait right away, so quick answers keep the order of the questions.
      const p = handle(parsed)
        .catch((e) => {
          log('internal error:', e?.stack || String(e));
          if (parsed && (typeof parsed.id === 'string' || typeof parsed.id === 'number')) fail(parsed.id, E_INTERNAL, 'Internal error');
        })
        .finally(() => pending.delete(p));
      pending.add(p);
    }
    if (buffer.length > 64 * 1024 * 1024) {
      buffer = '';
      fail(undefined, E_PARSE, 'Parse error: line too long');
    }
  });
  // The client closing our input is the signal to leave. Quick answers still go out first.
  process.stdin.on('end', () => {
    Promise.race([Promise.allSettled([...pending]), new Promise((r) => setTimeout(r, 1500))]).then(() => shutdown(0));
  });
  // The client is gone and so is the pipe: there is nobody to flush to.
  process.stdout.on('error', () => shutdown(0, { flush: false }));
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  process.on('exit', killAllChildren);
  process.on('uncaughtException', (e) => {
    log('uncaught:', e?.stack || String(e));
  });
  process.on('unhandledRejection', (e) => {
    log('unhandled:', e?.stack || String(e));
  });
  log(`ready, working folder ${process.cwd()}`);
}

// ---------------------------------------------------------------------------------------
// --setup: the only place where anything is downloaded
// ---------------------------------------------------------------------------------------
async function sha256Of(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Downloads one file, continuing a partial one, and checks its size and hash before keeping it. */
export async function download(file, dir, onBytes = () => {}, { retryMs = 1500 } = {}) {
  const dest = path.join(dir, file.name);
  const partial = `${dest}.partial`;
  fs.mkdirSync(dir, { recursive: true });
  const sizeOf = (p) => {
    try {
      return fs.statSync(p).size;
    } catch {
      return -1;
    }
  };
  if (sizeOf(dest) === file.bytes) return onBytes(file.bytes);
  fs.rmSync(dest, { force: true });
  if (sizeOf(partial) > file.bytes) fs.rmSync(partial, { force: true });

  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    let have = Math.max(0, sizeOf(partial));
    if (have < file.bytes) {
      try {
        const res = await fetch(file.url, { headers: have ? { Range: `bytes=${have}-` } : {}, redirect: 'follow' });
        if (res.status === 416) {
          fs.rmSync(partial, { force: true });
          continue;
        }
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        // 200 instead of 206 means the server ignored the range: start over.
        const append = res.status === 206 && have > 0;
        if (!append) have = 0;
        const out = fs.createWriteStream(partial, { flags: append ? 'a' : 'w' });
        try {
          for await (const chunk of res.body) {
            if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
            have += chunk.length;
            onBytes(Math.min(have, file.bytes));
          }
        } finally {
          await new Promise((r) => out.end(r));
        }
      } catch (e) {
        lastError = e;
        log(`download of ${file.name} interrupted (${e?.message || e}), attempt ${attempt + 1}`);
        await new Promise((r) => setTimeout(r, retryMs * (attempt + 1)));
        continue;
      }
    }
    if (sizeOf(partial) < file.bytes) {
      // The connection closed early without an error: keep what arrived and ask for the rest.
      lastError = new Error('ended early');
      await new Promise((r) => setTimeout(r, retryMs * (attempt + 1)));
      continue;
    }
    if (sizeOf(partial) !== file.bytes || (file.sha256 && (await sha256Of(partial)) !== file.sha256)) {
      fs.rmSync(partial, { force: true });
      throw new ToolError(msg('setup.corrupt', { name: file.name }));
    }
    fs.renameSync(partial, dest);
    return onBytes(file.bytes);
  }
  log(`download of ${file.name} failed: ${lastError?.message || lastError}`);
  throw new ToolError(msg('setup.download', { name: file.name }));
}

async function setupPython(ability, emit) {
  const uv = findProgram('uv');
  if (!uv) throw new ToolError(msg('setup.nouv'));
  const script = ability === 'speak' ? SPEAK_SCRIPT : TRANSCRIBE_SCRIPT;
  const dir = ability === 'speak' ? kokoroDir() : whisperDir();
  const files = ability === 'speak' ? KOKORO_FILES : WHISPER_FILES;

  emit({ step: `${ability}.packages`, done: 0, total: 1 });
  if (!(await packagesReady(ability, { fresh: true }))) {
    // Online on purpose: uv fetches the packages (and a Python, when the computer has none) into its own cache.
    const res = await run(uv, uvArgs(script, ['--check'], { offline: false }), { timeoutMs: 30 * 60_000, cwd: os.tmpdir(), env: helperEnv() });
    if (res.code !== 0 || !/"ok":\s*true/.test(res.stdout)) {
      log(`package install failed:`, tail(res.stderr, 1500).trim());
      throw new ToolError(msg('setup.packages'));
    }
    packagesOk.delete(ability);
  }
  emit({ step: `${ability}.packages`, done: 1, total: 1 });

  const total = files.reduce((n, f) => n + f.bytes, 0);
  const got = new Map(files.map((f) => [f.name, 0]));
  const report = () => emit({ step: `${ability}.model`, done: [...got.values()].reduce((a, b) => a + b, 0), total }, { throttle: true });
  emit({ step: `${ability}.model`, done: 0, total });
  for (const file of files) {
    await download(file, dir, (bytes) => {
      got.set(file.name, bytes);
      report();
    });
  }
  emit({ step: `${ability}.model`, done: total, total });
}

async function setupVision(emit) {
  if (!ollamaIsLocal()) throw new ToolError(msg('ollama.remote'));
  if (!(await ollamaVersion()) && !findProgram('ollama')) throw new ToolError(msg('setup.noollama'));
  await ensureOllama();
  emit({ step: 'vision.model', done: 0, total: VISION_BYTES });
  if (await ollamaHasModel()) return emit({ step: 'vision.model', done: VISION_BYTES, total: VISION_BYTES });
  // Ollama downloads into its own folder and resumes by itself; we only relay its progress.
  const res = await fetch(`${ollamaUrl()}/api/pull`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: VISION_MODEL, stream: true }) });
  if (!res.ok || !res.body) throw new ToolError(msg('setup.pull', { detail: `HTTP ${res.status}` }));
  const layers = new Map();
  let buffer = '';
  let success = false;
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      if (obj.error) throw new ToolError(msg('setup.pull', { detail: String(obj.error).slice(0, 300) }));
      if (obj.status === 'success') success = true;
      if (obj.digest && typeof obj.total === 'number') {
        layers.set(obj.digest, { total: obj.total, completed: typeof obj.completed === 'number' ? obj.completed : 0 });
        const done = [...layers.values()].reduce((n, l) => n + l.completed, 0);
        emit({ step: 'vision.model', done: Math.min(done, VISION_BYTES), total: VISION_BYTES }, { throttle: true });
      }
    }
  }
  if (!success && !(await ollamaHasModel())) throw new ToolError(msg('setup.pull', { detail: 'the download stopped' }));
  emit({ step: 'vision.model', done: VISION_BYTES, total: VISION_BYTES });
}

async function runSetup(target) {
  const targets = target === 'all' ? ['speak', 'transcribe', 'vision'] : [target];
  if (!targets.every((t) => ['speak', 'transcribe', 'vision'].includes(t))) {
    process.stderr.write(`${msg('setup.usage')}\n`);
    return 2;
  }
  let lastKey = '';
  let lastAt = 0;
  const emit = (obj, { throttle = false } = {}) => {
    // At most four lines a second for the same step, so a progress bar is smooth and the pipe is not flooded.
    if (throttle && obj.step === lastKey && Date.now() - lastAt < 250) return;
    lastKey = obj.step;
    lastAt = Date.now();
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  };
  const failed = [];
  for (const t of targets) {
    try {
      if (t === 'vision') await setupVision(emit);
      else await setupPython(t, emit);
      emit({ step: t, done: 1, total: 1, ok: true });
    } catch (e) {
      failed.push(t);
      if (!(e instanceof ToolError)) log(`setup ${t} failed:`, e?.stack || String(e));
      emit({ step: t, done: 0, total: 1, ok: false, error: e instanceof ToolError ? e.message : msg('failed', { detail: String(e?.message || e).slice(0, 300) }) });
    }
  }
  emit({ step: 'done', done: targets.length - failed.length, total: targets.length, ok: failed.length === 0, failed });
  return failed.length ? 1 : 0;
}

// ---------------------------------------------------------------------------------------
// Entry point. Importing this file (the tests do) starts nothing.
// ---------------------------------------------------------------------------------------
async function main(argv) {
  // Anything that prints by accident must not land in the protocol stream.
  console.log = (...a) => process.stderr.write(`${a.join(' ')}\n`);
  // The program that starts an MCP server does not promise which folder it starts in, so
  // the app can name the bot's folder; file names in tool calls are read against it.
  const at = argv.indexOf('--workdir');
  if (at >= 0) {
    const dir = argv[at + 1] ?? '';
    try {
      if (!dir || dir.startsWith('--')) throw new Error('missing folder');
      process.chdir(dir);
    } catch (e) {
      log(`--workdir: cannot use "${dir}": ${e?.message || e}`);
      return exitFlushed(2);
    }
  }
  if (argv.includes('--status')) {
    const status = await getStatus();
    process.stdout.write(argv.includes('--json') ? `${JSON.stringify(status)}\n` : `${statusText(status)}\n`);
    killAllChildren();
    return exitFlushed(0);
  }
  if (argv.includes('--setup')) {
    process.on('exit', killAllChildren);
    process.on('SIGINT', () => process.exit(130));
    process.on('SIGTERM', () => process.exit(143));
    const code = await runSetup(argv[argv.indexOf('--setup') + 1] ?? '');
    // An Ollama we started ourselves stays up only as long as we do.
    killAllChildren();
    return exitFlushed(code);
  }
  return serve();
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((e) => {
    log('fatal:', e?.stack || String(e));
    process.exit(1);
  });
}
