# Cómo funciona Saberi

[Volver al README](../../README.es.md)

## Cómo funciona

1. **Medir.** Antes de enseñar, el tutor descubre hasta dónde llega tu entendimiento en cada parte de la
   que depende la lección. Marcas tu confianza en cada respuesta: acertar adivinando no cuenta como saber.
2. **Planificar.** Arma el mapa de prerrequisitos desde tu punto de partida hasta el objetivo, solo con lo
   que falta. El mapa cambia cuando tu entendimiento resulta distinto de lo previsto.
3. **Enseñar.** Cada paso se apoya en algo que ya entiendes. Predices, recibes la explicación y la
   compruebas con una pregunta sobre un caso nuevo. Una confusión se aclara antes de construir nada
   encima.
4. **Comprobar.** Una idea solo entra en tu grafo cuando tus respuestas muestran que la dominas. Lo decide
   la app, no el modelo.
5. **Repasar.** Cada idea vuelve en una pregunta nueva poco antes de que la olvides. Toma un minuto.
6. **Practicar.** En sesiones aparte, problemas variados en los que el método correcto tiene que venir a la
   mente sin que se lo nombre, empezando por lo que se está debilitando y por los errores que ya cometiste.

**Piensa en voz alta.** Junto con la respuesta, escribe o dicta cómo llegaste a ella. Así el tutor ve el
razonamiento, no solo si está bien o mal, y encuentra la idea equivocada que llevó al error.

**Resuelve a mano.** La pizarra con lápiz está al lado de la conversación, con presión real, resaltador y
borrador. El tutor lee lo que escribiste, incluso lo que tachaste.

**Trae tus PDF.** Importa los apuntes o el libro. El tutor busca los fragmentos que importan, pide las
páginas que necesita y cita "(p. 42)" con un enlace a la página.

**Pide ayuda sin formular la duda.** En *Ayuda* están *No entendí*, *Otro ejemplo*, *Más simple* y otras.
Selecciona cualquier fragmento para preguntar solo sobre él.

**Mira la idea.** Cuando el paso tiene forma, el tutor dibuja sin esperar a que se lo pidas, y la pregunta
es sobre lo que muestra la figura: gráficos con controles deslizantes, rectas numéricas, árboles de
probabilidad, diagramas, moléculas, dibujos paso a paso, tableros de ajedrez y piezas en 3D que giras y
cortas para ver por dentro.

**Ponte a prueba sin ayuda.** El simulacro es contra reloj y sin pistas. Lo que fallas vuelve al repaso al
día siguiente, y Progreso compara lo que recordaste con lo que preveía el repaso espaciado.

## Por qué funciona

Un chat de IA responde lo que preguntas. Eso ayuda a entender en el momento, pero no garantiza que lo
recuerdes la semana siguiente ni que puedas resolverlo por tu cuenta. Saberi se apoya en dos técnicas que
la investigación sobre el aprendizaje señala como las de mayor utilidad
([Dunlosky et al., 2013](https://doi.org/10.1177/1529100612453266)):

- **Práctica de recuperación.** Responder de memoria fija más que releer
  ([Roediger y Karpicke, 2006](https://doi.org/10.1111/j.1467-9280.2006.01693.x)). Por eso cada paso
  termina en una pregunta, y la pregunta pide aplicar la idea, no repetir la explicación.
- **Repaso espaciado.** Repasar en intervalos crecientes retiene más que estudiar todo de una vez
  ([Cepeda et al., 2006](https://doi.org/10.1037/0033-2909.132.3.354)). Cada idea se programa con FSRS-5.

<img src="memory.svg" alt="Probabilidad de recordar una idea en 90 días: con Saberi se mantiene por encima del 90% con repasos en los días 3, 14 y 49; sin repasar cae al 36%" />

Sin repasar, la probabilidad de recordar una idea cae a cerca del 56% en un mes. Con tres repasos cortos,
que Saberi trae cuando la probabilidad llega al 90%, sigue por encima del 90% en el día 90. La curva la
calcula FSRS-5 con los mismos parámetros que usa la app.

<img src="intervals.svg" alt="Días hasta el próximo repaso: acertando, 3, 11, 35, 101 y 269 días; con esfuerzo, de 1 a 5 días" />

Cada acierto aleja el próximo repaso; cuando cuesta recordar, vuelve antes. Cinco aciertos seguidos cubren
más de un año, lo que mantiene corto el repaso diario incluso con cientos de ideas.

## El conocimiento que queda

Lo que aprendes se acumula como **proposiciones unidas a sus premisas**, en un grafo que te acompaña entre
sesiones. Una lección nueva empieza por lo que el grafo ya tiene, y el tutor refuerza un prerrequisito que
se está debilitando antes de construir sobre él.

El tutor propone registrar una idea, pero la app la contrasta con tus respuestas sobre ella:

| Lo que muestran tus respuestas | Lo que registra la app |
|---|---|
| La última respuesta fue incorrecta | Nada: la idea todavía no se aprendió |
| Fallaste en el camino, o acertaste sin estar seguro | Idea frágil: vuelve al repaso en 1 día |
| Acertaste con seguridad | Vuelve en unos 3 días |
| Acertaste dos veces, una de ellas resolviendo (abierta o a mano) | Firme: vuelve en unas 2 semanas |

Los errores de razonamiento que nota el tutor van a un **cuaderno de errores**. Vuelven en la práctica, en
preguntas hechas para que aparezca el mismo error, hasta que aciertes. La app también mide tu
**calibración**: cuando dices estar seguro, cuánto sueles acertar. Si tiendes a confiarte demasiado, el
tutor te pide justificar un paso antes de responder.

Saberi guarda las ideas, los vínculos entre ellas y tus respuestas. No guarda notas sobre tu capacidad.

## Rendimiento

<img src="dictation.svg" alt="Tiempo para transcribir 33 segundos de voz: Turbo 0,75 s en la GPU frente a 32,5 s en la CPU" />

El dictado corre Whisper en tu propia computadora, y el audio nunca sale de ella. El texto aparece mientras
hablas; en la pausa, el modelo elegido entrega la versión final del fragmento.

| Modelo | Tamaño | GPU (RTX 3060 Laptop) | CPU (Ryzen 7 5800H) | Ganancia |
|---|---|---|---|---|
| Base | 60 MB | 1,16 s | 1,92 s | 1,7× |
| Small | 190 MB | 0,44 s | 6,87 s | 15× |
| Turbo | 574 MB | 0,75 s | 32,47 s | 43× |

33 s de voz, mediana de 3 ejecuciones con el modelo cargado, medido con la prueba
`dictation::tests::transcribes_a_wav`. La app elige sola: Turbo con GPU, Small sin ella.

<img src="installers.svg" alt="Tamaño de los instaladores: 9,5 y 10,2 MB en macOS, 12,7 MB en Windows, de 10,3 a 21,3 MB en Linux; AppImage, de 83 a 93 MB" />

La app está hecha con [Tauri](https://tauri.app) y usa el navegador del propio sistema en lugar de incluir
uno. Los modelos de voz solo se descargan si usas el dictado.

## Descargar y empezar

**[Descargar en la página de Releases](https://github.com/edhlz/saberi/releases/latest)**

- **Windows** (x64): instalador `.exe` de un clic, que se actualiza solo. Todavía no está firmado, así que
  SmartScreen avisa la primera vez.
- **macOS** (Apple Silicon e Intel): `.dmg`. Todavía no está firmado; la primera vez, ábrelo con clic
  derecho › Abrir.
- **Linux** (x64 y ARM64): `.deb` para Ubuntu, Debian y Mint; `.rpm` para Fedora y openSUSE;
  [`PKGBUILD`](../../packaging/aur/PKGBUILD) para Arch y derivados (`makepkg -si`); `.AppImage` para el resto.

Para el tutor, el camino más simple es tu plan de Claude (Pro o Max), a través de **Claude Code**. La primera
vez, Saberi instala el programa con el instalador oficial de Anthropic y abre el navegador para que inicies
sesión, sin terminal; si ya usas Claude Code, lo encuentra solo. En Configuración › Modelos también puedes
usar la API de Anthropic, OpenAI, OpenRouter, Google Gemini, DeepSeek o Groq, o un modelo local en Ollama o
LM Studio.

El dictado usa la GPU con Vulkan en Windows y en Linux x64, y con Metal en los Mac Intel. En los Mac con
Apple Silicon y en Linux ARM64, corre en la CPU.

## Tus modelos, tus datos

- **Tus modelos.** El tutor responde con el modelo que elijas, con tu suscripción o tu clave. Sin cuenta, sin
  suscripción a Saberi, sin intermediarios.
- **Almacenamiento local.** Sesiones, grafo y repasos quedan en una base de datos SQLite en tu computadora,
  con los PDF al lado.
- **Copias de seguridad.** Configuración › Acerca de guarda todo en un archivo `.saberi`, sin las claves de
  API, y restaura desde él. Además, la app guarda una copia automática por día, las últimas 7.
- **Lo que sale de tu equipo.** Para responder, la parte necesaria de la conversación va al modelo que
  elegiste. Con un modelo local, nada de eso sale. Cuando la clase muestra una imagen, el término buscado
  va a Wikimedia Commons; se desactiva en Configuración › Tutor.
- **Claves protegidas.** Las claves de API quedan en el backend en Rust; la interfaz solo sabe si existe una,
  nunca cuál es. Una clave solo va al servidor para el que se guardó.
- **Comportamiento a la vista.** Las instrucciones que sigue el tutor están en
  [`src/lib/tutor/prompts.ts`](../../src/lib/tutor/prompts.ts) y en cada recurso de [`src/blocks/`](../../src/blocks).
