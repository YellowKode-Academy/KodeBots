# KodeBots

[English](README.md) · **Español** · [Português](README.pt-BR.md)

Una oficina de bots para empresas de una sola persona. Tú eres el dueño y los bots son el equipo: cada uno tiene su función, sus reglas, sus conexiones y su carpeta. Tú pides, ellos trabajan a la vista y tú revisas el resultado.

KodeBots es una página local que habla con el **Claude Code que ya está instalado y con sesión iniciada en tu computadora**. No inicia sesión por ti, no guarda tu cuenta y no modifica Claude Code: solo lo ejecuta en modo sin pantalla (`claude -p`) con los permisos que elegiste.

Código abierto, gratis, licencia MIT. Tus datos se quedan en tu computadora. La interfaz está en inglés (por defecto), español y portugués de Brasil: cámbiala en **Ajustes → Idioma de KodeBots** o en el primer paso de la guía.

**[⬇ Descargar KodeBots](https://github.com/YellowKode-Academy/KodeBots/releases/latest)** para Windows, Mac o Linux. Un solo archivo, y no instalas Node.js. [Cómo instalar](#instalar).

**[Visita el sitio](https://yellowkode-academy.github.io/KodeBots/)**: conoce a los bots, mira las películas, juega y llévate un fondo de pantalla.

https://github.com/user-attachments/assets/ace76127-c369-4e96-a1f3-4b74e91613be

**Made of Code**, una película de 91 segundos con los cuatro bots iniciales, con sonido y textos en inglés. La imagen es 3D dibujado por código que escribió Claude Code; la música fue generada.

Y este es KodeBots trabajando de verdad:

https://github.com/user-attachments/assets/e3336818-af4b-4718-bc28-f61d5616abd8

La demostración dura 73 segundos, con sonido y narración en inglés. Si el video no aparece arriba, [abre el archivo del video](docs/media/kodebots-demo.mp4).

Las tareas del video son reales: cada una corrió en un Claude Code de verdad, y la etiqueta en pantalla dice cuánto se aceleró cada espera. Un bot construye un juego pequeño para el navegador, el coordinador reparte un lanzamiento entre dos bots, un informe semanal sale de las notas, un bot graba un video narrado con la voz del Estudio local, y la dueña responde los pedidos de acceso. La empresa, Aurora Bakery, es inventada, y sus números también; la narradora es una voz generada, la música y los efectos de sonido también se generaron, y las tres imágenes que el bot convierte en video se dibujaron para la demostración.

<p align="center"><img src="docs/media/kodebots-team.gif" alt="El coordinador entrega el trabajo a dos bots, y cada uno empieza a trabajar en su mesa" width="720"></p>

| | |
|---|---|
| <img src="docs/screenshots/office.webp" alt="La oficina, con un bot respondiendo"><br>**Oficina.** Tú pides, el bot trabaja donde lo puedes ver, y la respuesta queda en la lista de actividad. | <img src="docs/screenshots/approval.webp" alt="Un bot pidiendo acceso a la dueña"><br>**Tú decides.** Un bot que necesita un acceso nuevo se detiene y pregunta. Apruebas o niegas. |
| <img src="docs/screenshots/notebook.webp" alt="Un informe semanal escrito por un bot, en el cuaderno"><br>**Cuaderno.** Las notas de la empresa, en Markdown. Los bots leen y escriben ahí, y tú también. | <img src="docs/screenshots/routines.webp" alt="Cuatro rutinas con sus horarios"><br>**Rutinas.** Trabajo que se repite solo, a la hora que elegiste. |
| <img src="docs/screenshots/bots.webp" alt="Los cuatro bots iniciales"><br>**Bots.** Cada uno con un trabajo, instrucciones, conexiones y una carpeta propia. | <img src="docs/screenshots/connections.webp" alt="La pantalla de conexiones con el Estudio local"><br>**Conexiones.** Las herramientas que tu empresa ya usa, y un estudio de voz y video en tu computadora. |

## Instalar

Descarga el archivo de tu sistema en la [versión más reciente](https://github.com/YellowKode-Academy/KodeBots/releases/latest). Trae todo lo que KodeBots necesita para abrir: no instalas Node.js.

| Sistema | Archivo | Qué hacer |
|---|---|---|
| Windows 10 u 11 | `KodeBots-Setup-…exe` | Ábrelo. Se instala solo para tu usuario, no pide contraseña de administrador y pone el icono de KodeBots en el Escritorio y en el menú Inicio. |
| Mac con chip de Apple (M1 o más nuevo) | `KodeBots-…-macos-arm64.zip` | Abre el zip y arrastra KodeBots a Aplicaciones. |
| Linux (Intel o AMD de 64 bits) | `kodebots-…-linux-x64.tar.gz` | Descomprímelo y ejecuta `./kodebots/install.sh`. KodeBots va al menú de aplicaciones. |

Antes de la primera tarea, instala [Claude Code](https://code.claude.com/docs/en/setup) e inicia sesión en tu cuenta desde él. KodeBots nunca inicia sesión por ti: usa el Claude Code que está en tu computadora.

Conviene saber:

- **El aviso al abrirlo.** Los archivos todavía no están firmados, así que el sistema no sabe quién los hizo. En Windows aparece un cuadro azul que dice "Windows protegió su PC": haz clic en **Más información** y luego en **Ejecutar de todas formas**. En Mac el sistema dice que no puede verificar la aplicación: abre **Ajustes del Sistema → Privacidad y seguridad** y haz clic en **Abrir igualmente**. Para estar seguro de que el archivo es el publicado aquí, compáralo con el archivo `SHA256SUMS` de la misma versión.
- **Si Windows lo bloquea sin la opción "Ejecutar de todas formas".** Algunas computadoras con Windows 11 tienen activado el Control inteligente de aplicaciones, que detiene los instaladores sin firma y no ofrece salida. Prueba la versión sin instalar nada, más abajo; todavía no pudimos confirmarlo en una computadora así.
- **Para abrirlo y cerrarlo.** El icono abre KodeBots en segundo plano y muestra su ventana; hacer clic en el icono otra vez muestra la ventana otra vez. KodeBots sigue funcionando después de que cierras esa ventana. Para apagarlo, haz clic en **Cerrar** al final del menú lateral, o abre **Ajustes → Computadora → Cerrar KodeBots**.
- **Tus datos se quedan.** Bots, notas e historial viven en la carpeta `.kodebots` de tu carpeta de usuario. Instalar una versión nueva sobre la anterior, o quitar KodeBots, no la toca.
- **Versiones nuevas.** KodeBots no se actualiza solo. Descarga el archivo nuevo e instálalo sobre el anterior.
- **Qué trae dentro.** KodeBots y el [Node.js](https://nodejs.org/) oficial, sin cambios, que es lo que lo hace funcionar. Las conexiones del catálogo que empiezan con `npx` siguen necesitando Node.js instalado en la computadora.
- **Mac y Linux.** Estos dos paquetes se arman y se abren con una prueba automática en cada sistema, pero nadie los ha probado todavía en una computadora de verdad. Si algo sale mal, [cuéntanos](https://github.com/YellowKode-Academy/KodeBots/issues).

Windows también tiene una versión sin instalar nada: descomprime `KodeBots-…-windows-x64.zip` donde quieras y abre `KodeBots.cmd`.

## Qué necesitas tener instalado

| Programa | Para qué | Sin él |
|---|---|---|
| [Node.js 20 o más nuevo](https://nodejs.org/) | ejecuta KodeBots desde el código fuente, y las conexiones locales que empiezan con `npx` | desde el código fuente, KodeBots no abre. La [aplicación instalada](#instalar) trae el suyo |
| [Claude Code](https://code.claude.com/docs/en/setup), con tu cuenta iniciada | es quien realiza las tareas de los bots | KodeBots abre, pero ningún bot trabaja |

Opcionales. KodeBots funciona sin ellos y muestra en **Ajustes → Computadora** qué falta y qué deja de funcionar:

| Programa | Para qué |
|---|---|
| [Git](https://git-scm.com/downloads) | guardar versiones del trabajo de los bots |
| [uv](https://docs.astral.sh/uv/getting-started/installation/) | la voz y la transcripción del Estudio local, y conexiones escritas en Python |
| [pnpm](https://pnpm.io/installation) | los proyectos de código reutilizan dependencias en vez de descargarlas otra vez |
| [FFmpeg](https://ffmpeg.org/download.html) | el video del Estudio local (unir imágenes y narración) |
| [Ollama](https://ollama.com/download) | la lectura de imágenes del Estudio local y la búsqueda por significado en las notas, hechas solo en tu computadora |

### Estudio local

KodeBots trae una conexión propia para voz (Kokoro), transcripción (Whisper), lectura de imágenes (un modelo pequeño de visión en Ollama) y video (FFmpeg). Todo funciona en tu computadora: sin cuenta, sin pagar y sin enviar nada afuera. Abre **Conexiones → Estudio local**, haz clic en **Preparar** junto a lo que quieras usar (la voz descarga cerca de 400 MB, la transcripción cerca de 590 MB y el modelo de imágenes cerca de 3,4 GB, una sola vez) y luego en **Ponerlo a disposición de los bots**. En una tarea, escribe `@estudio` para pedir una narración, una transcripción, la descripción de una imagen o un video.

Si prefieres no instalar nada, la conexión **ElevenLabs** del catálogo hace narración con voz en su nube.

## Cómo ejecutarlo desde el código fuente

Para quien quiere cambiar KodeBots o seguir su desarrollo. Para solo usarlo, mira [Instalar](#instalar).

```bash
git clone https://github.com/YellowKode-Academy/KodeBots.git
cd KodeBots
npm install
npm run dev
```

Abre http://127.0.0.1:5179. La primera vez KodeBots crea cuatro bots (Maestro, que coordina, Lupa, Tinta y Byte), un paquete de habilidades de negocio y muestra una guía de dos minutos por las pantallas.

Para usarlo como una aplicación, sin las herramientas de desarrollo:

```bash
npm run build:app   # una vez, y de nuevo después de cada actualización
npm start           # abre KodeBots en una ventana propia
npm run shortcut    # opcional: pone un icono de KodeBots en tu Escritorio
```

`npm start` usa Edge o Chrome para la ventana cuando alguno está instalado, y tu navegador habitual en caso contrario. El icono va al Escritorio en Windows y macOS y al menú de aplicaciones en Linux.

Mantén Claude Code actualizado (`claude update`). Las versiones antiguas no aceptan los modelos más nuevos; la campana de avisos de KodeBots te dice cuando hay una versión nueva.

## Qué hace

- **Oficina**: los bots aparecen trabajando, pensando, conversando y pidiendo ayuda.
- **Empezar por un objetivo**: elige lo que quieres (video corto, campaña, app, propuesta, investigación de dolores del cliente, la semana de tu negocio, una decisión difícil, ordenar el desorden), responde pocas preguntas y los bots siguen un plan por etapas.
- **Bots**: crea un bot describiendo lo que debe hacer; Claude Code propone la personalidad, las reglas y los ayudantes.
- **Compartir un bot**: Exportar guarda un bot en un archivo con sus instrucciones, ayudantes y pruebas; Importar un bot muestra las instrucciones para que las leas antes de que entre. La memoria, las conversaciones, los permisos, las conexiones y las credenciales nunca van en el archivo, y un bot importado empieza sin conexiones y con la autonomía predeterminada.
- **Equipos listos**: en Bots, elige un equipo entero para tu tipo de empresa: consórcios (el plan brasileño de compra en grupo), tienda de barrio, oficina contable, agencia de marketing, clínica o inmobiliaria. Cada uno trae un coordinador, los especialistas, sus pruebas y rutinas sugeridas. Lees todas las instrucciones antes de que se cree algo, los bots empiezan sin conexiones y con la autonomía predeterminada, y las rutinas llegan apagadas. La casilla que convierte al coordinador del equipo en el coordinador de tu empresa viene marcada solo para un equipo de la galería, y solo cuando tu empresa no tiene coordinador o todavía tiene al Maestro inicial con sus instrucciones tal como vinieron; en cualquier otro caso, y siempre para un equipo que llegó en un archivo, viene sin marcar, y la pantalla dice qué significa cada opción. Exportar un equipo guarda tus bots en un solo archivo, e Importar un equipo desde un archivo trae un equipo que alguien te envió, con las mismas reglas.
- **Coordinador**: un bot recibe el pedido y reparte el trabajo entre los demás, en paralelo.
- **Clones**: un bot puede dividirse en copias para una tarea; lo que las copias aprenden pasa por un revisor adversario antes de convertirse en memoria.
- **Rutinas**: trabajo que se repite solo. Elige el bot, qué hace y cuándo (todos los días, de lunes a viernes, una vez por semana, una vez al mes); el resultado queda en el Historial como cualquier tarea. Las rutinas funcionan mientras KodeBots está abierto en la computadora, y una que se perdió con él cerrado se puede hacer una vez al abrirlo.
- **Proyectos**: propuesta, tablero de tareas (kanban) con fechas límite, "Hacer en orden" para ejecutar las etapas una tras otra, y las entregas.
- **Cuaderno**: las notas de la empresa en archivos Markdown comunes, con `[[enlaces entre notas]]`, búsqueda y edición lado a lado. Cuando un bot u otro programa cambia una nota abierta, se actualiza en pantalla.
- **Conexiones**: catálogo de servidores MCP oficiales, con permiso por herramienta.
- **Permisos y automatizaciones**: cada herramienta en Automático, Permitida o Bloqueada; automatizaciones (hooks) listas para bloquear comandos peligrosos, proteger archivos, hacer copias de seguridad y llevar un registro.
- **Habilidades**: las recetas de la empresa y las de tu perfil de Claude Code, llamadas con `/` en el campo de tarea.
- **Uso y costo**: cuánto gastó cada bot y cada modelo, límite diario, límite por bot y tope por tarea.
- **Pruebas**: para cada bot, algunos pedidos de ejemplo y lo que una buena respuesta debe tener. Ejecútalas antes y después de cambiar las instrucciones del bot para ver si mejoró o empeoró.
- **Aprobar por el celular**: actívalo en Ajustes → Computadora, apunta la cámara del celular al código y responde desde el celular lo que piden los bots, en la misma red Wi-Fi. Un pedido también sobrevive a cerrar y volver a abrir la página. Con las tareas por el celular encendidas, un pedido de acceso nuevo solo se responde en la computadora (mira "Tareas por el celular").
- **Papelera**: lo que tú o un bot eliminan va a la papelera; Ajustes → Papelera devuelve bots, proyectos, notas, tareas, conversaciones, conexiones y rutinas.
- **Avisos**: versión nueva de Claude Code, tareas esperándote, límite casi agotado, programas que faltan.

## Un juego para la hora del café

**¡Delega!** es un juego pequeño con los cuatro bots iniciales. El trabajo no para de salir de la bandeja de entrada que nunca se vacía, directo hacia tu escritorio: llama al bot que corresponde a cada tarea (Lupa para investigar, Byte para código, Tinta para texto) antes de que caiga en tu montón. Las hojas de cálculo piden varias llamadas, la Fecha límite cierra cada día, y cuando Maestro está cargado reparte las próximas seis tareas de una vez. Entrega de lunes a viernes y la semana es tuya. Una partida dura unos tres minutos.

- **Dónde**: el botón 🎮 al lado de "Ver demo", en la Oficina. Se abre en otra ventana, corre entero en tu navegador y no gasta nada de tu plan.
- **Controles**: toca o haz clic en los bots. En el teclado, `←` `↓` `→` (o `1` `2` `3`) llaman a Lupa, Byte y Tinta, `espacio` llama a Maestro, `P` pausa, `M` apaga el sonido y `L` cambia el idioma. Con el juego en pausa el trabajo queda escondido, y vuelve a moverse un instante antes de que los bots respondan de nuevo.
- **En la web**: `npm run build:game` arma el juego en `dist/game`, una carpeta de archivos comunes (unos 100 KB) que funciona en cualquier alojamiento, en cualquier dirección. Hay que abrirlo desde una dirección web: el navegador no corre el juego desde un archivo del disco. No hace ninguna petición a ningún lado y solo guarda tu récord y la elección del sonido, en tu dispositivo. La licencia de la tipografía va en la carpeta, y [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) dice lo que KodeBots distribuye que no es suyo.

## Cómo gasta menos y acierta más

- **Tarea pequeña, modelo pequeño**: con el modelo "Automático económico", reglas simples (sin llamar a la IA) envían cada tarea a Haiku, Sonnet u Opus.
- **Memoria por búsqueda de palabras (BM25)**: antes de una tarea nueva, los pasajes más relevantes de las notas de la empresa entran en el pedido. Funciona en local y no gasta tokens. En Ajustes hay una prueba que mide Recall@K, MRR y Precision@K.
- **Búsqueda por significado (opcional)**: con Ollama instalado, haz clic en Preparar en Ajustes → Modelo y empresa para descargar un modelo pequeño (unos 620 MB, una sola vez). Desde entonces una nota se encuentra aunque no comparta ninguna palabra con la pregunta, y las dos búsquedas se combinan. Funciona en tu computadora y no gasta tokens.
- **Revisor (LLM as a judge)**: al terminar una tarea del tablero, una regla en código confirma que el archivo pedido existe y el modelo pequeño compara el pedido con la entrega, leyendo los archivos guardados. Con "Aprobar solo" activado, lo que el revisor aprueba va directo a Terminado y tú solo miras lo que marcó.
- **Modelo de reserva**: si el modelo elegido está saturado, la tarea continúa en otro.
- **Rastro**: cada ejecución registra modelo, tokens, costo equivalente, tiempo, fallo y herramientas usadas.
- **Aprobación humana y mínimo privilegio**: cada bot solo tiene las conexiones que marcaste; las acciones rechazadas se convierten en un pedido de acceso.

## Tareas por el celular

Desde el sofá, por el celular: pídele algo a un bot ("haz el informe de la semana") y lee la respuesta ahí mismo.

- **Sin servidor en el medio.** El celular habla directo con tu computadora por tu red Wi-Fi. Nada pasa por internet, no hay cuenta que crear ni servidor que alquilar. Fuera de casa todavía no funciona.
- **Dos interruptores, los dos en Ajustes → Computadora.** Primero "Aprobar por el celular", que da la dirección y el código para apuntar la cámara. Después "Pedir tareas a los bots por el celular", que queda apagado hasta que lo enciendas. El celular no puede encenderlo, y apagar la aprobación apaga las tareas también.
- **El celular solo pide; quien trabaja es la computadora.** KodeBots tiene que estar abierto en la computadora. La tarea corre como una tarea escrita ahí: el mismo bot, los mismos permisos, el mismo límite diario. Lo que escribes en el celular le llega al bot como texto simple: una línea que en la computadora ejecutaría un comando o una skill, ahí es solo texto.
- **Lo que el celular puede hacer**: ver los bots, enviar una tarea de hasta 2.000 caracteres, seguir las tareas que envió y leer las respuestas. La página no tiene cómo abrir tus notas, archivos, historial, conexiones ni ajustes. Pero un bot llamado desde el celular trabaja con lo que ese bot alcanza en la computadora, y su respuesta puede llevar eso al celular: un bot que lee tus notas puede citarlas en lo que responde.
- **Límites**: 5 tareas en la fila a la vez y 12 por hora. Una tarea que nadie tomó en 12 horas no empieza después, de sorpresa.
- **Quién puede usarlo**: quien tenga la dirección de la página y esté en tu red puede pedir trabajo a los bots y responder a la pregunta que un bot deja para una persona. Guarda la dirección solo para ti; si alguien la vio, genera una dirección nueva en el mismo panel (la página abierta en la dirección anterior avisa y se detiene).
- **Un acceso nuevo solo se libera en la computadora.** Mientras "Pedir tareas a los bots por el celular" está encendido, ningún pedido de acceso nuevo aparece en el celular ni se puede responder desde ahí, venga de la tarea que venga, también de una escrita en la computadora: el celular solo dice cuántos esperan en la computadora. Así, quien tiene la dirección puede pedir trabajo, pero no puede ser quien deja que un bot alcance algo nuevo. La pregunta de un bot para una persona (un inicio de sesión, un código, una decisión) se sigue respondiendo desde el celular. Con las tareas por el celular apagadas, la aprobación por el celular funciona como siempre. En la computadora, la tarjeta de un pedido que vino de una tarea del celular lo dice y muestra lo que se pidió en el celular.

## Dónde están los datos

Todo está en `~/.kodebots` (cámbialo con la variable `KODEBOTS_HOME`): bots, conversaciones, proyectos, notas de la empresa en archivos Markdown comunes, registro de uso y papelera. Nada se envía a servidores de KodeBots, porque no existen. La única consulta externa que KodeBots hace por su cuenta es preguntar al registro público de npm cuál es la versión más reciente de Claude Code. Los modelos del Estudio local y de la búsqueda por significado solo se descargan cuando haces clic en Preparar.

Las credenciales de las conexiones (tokens, llaves) se guardan cifradas (AES-256-GCM). En Windows la llave está protegida por tu cuenta de Windows, así que el archivo no sirve en otra cuenta ni en otra computadora; en macOS y Linux la llave es un archivo que solo tu usuario puede leer. Ningún bot puede leer la llave, y una credencial que aparezca en lo que dice un bot se oculta antes de llegar a la pantalla, al historial o al registro.

## Límites conocidos

- Probado principalmente en Windows 11.
- Las conexiones que piden iniciar sesión en el navegador (OAuth) dependen del inicio de sesión hecho por el propio Claude Code.
- El aislamiento de comandos (sandbox) de Claude Code no existe en Windows nativo.
- En macOS y Linux la llave de la bóveda de credenciales es un archivo que solo tu usuario puede leer; todavía no se usa el llavero del sistema.
- Aprobar y pedir tareas por el celular solo funcionan dentro de tu red, por http simple: úsalos en una red en la que confíes.
- Las reglas que mantienen a un bot lejos de los archivos que no debe tocar son revisiones de cada comando. Sin un sandbox reducen el riesgo, no lo eliminan.
- El instalador fue probado por una persona solo en Windows 11. Los paquetes de macOS y Linux se arman y se abren con una prueba automática en cada sistema y todavía necesitan que alguien los pruebe en una computadora de verdad.
- Los instaladores no están firmados, así que Windows y macOS avisan antes de abrirlos, y no hay actualización automática.
- Los objetivos guiados entregan guiones, textos, planes y prototipos. Producir el archivo de video o de audio depende de una herramienta conectada.

## Contribuir

Lee [CLAUDE.md](CLAUDE.md): explica el propósito, la arquitectura y las reglas del proyecto, para personas y para Claude Code. Las habilidades en [.claude/skills](.claude/skills) muestran cómo probar y cómo añadir una conexión. Los textos nuevos de pantalla entran como `t('texto em português')` con su traducción en `src/locales`; `npm run i18n` lista lo que aún no tiene traducción (ese script necesita Node.js 22.6 o más nuevo). `npm test` ejecuta la suite automatizada, que usa un Claude Code falso y una carpeta de datos temporal: no gasta tokens y nunca toca tus datos. Para añadir un equipo a la galería, lee [teams/README.md](teams/README.md) (en inglés): un equipo es una carpeta con un archivo por idioma, y la suite lo comprueba.
