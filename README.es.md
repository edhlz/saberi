<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/mark-dark.svg"><img src="docs/img/mark-light.svg" width="76" alt=""></picture></p>

<h1 align="center">Saberi</h1>

<p align="center"><b>Un tutor de IA que enseña a partir de lo que ya entiendes.</b><br>
Descubre lo que sabes, enseña solo lo que falta y trae cada idea de vuelta antes de que la olvides.</p>

<p align="center">
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-windows-dark.svg"><img src="docs/img/get-windows-light.svg" alt="Descargar para Windows"></picture></a>&nbsp;
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-macos-dark.svg"><img src="docs/img/get-macos-light.svg" alt="Descargar para macOS"></picture></a>&nbsp;
  <a href="https://github.com/edhlz/saberi/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/get-linux-dark.svg"><img src="docs/img/get-linux-light.svg" alt="Descargar para Linux"></picture></a>
</p>

<p align="center">
  <a href="#cómo-es-una-lección">Lecciones</a> ·
  <a href="#cómo-funciona">Cómo funciona</a> ·
  <a href="#empieza-a-usarlo">Empieza a usarlo</a> ·
  <a href="#tus-datos">Tus datos</a> ·
  <a href="#contribuye">Contribuye</a>
  <br><sub><a href="README.md">English</a> · <a href="README.pt-BR.md">Português</a> · <b>Español</b></sub>
</p>

<p align="center"><img src="docs/es/lesson.webp" width="830" alt="Una lección sobre derivadas: el mapa de la lección a la izquierda, una explicación corta y un gráfico cuya recta tangente sigue un control deslizante"></p>

Un chat de IA responde lo que preguntas. Eso ayuda en el momento, pero no hace que lo recuerdes después. Saberi te da una clase: empieza donde termina tu entendimiento, comprueba cada paso con una pregunta y guarda lo que aprendiste en un grafo que crece con cada sesión.

Corre en tu computadora y usa la IA que ya tienes: un plan de Claude, una clave de API o un modelo local. La app está en español, inglés y portugués.

## Cómo es una lección

Cuando la idea tiene forma, el tutor la dibuja, y puedes explorar la figura.

<table>
  <tr>
    <td width="50%"><img src="docs/es/model.webp" alt="Un buje con brida en 3D, cortado para mostrar el interior"></td>
    <td width="50%"><img src="docs/es/chess.webp" alt="Un tablero de ajedrez con flechas de un caballo a la dama y la torre"></td>
  </tr>
  <tr>
    <td><sub><b>Piezas en 3D.</b> Gíralas, córtalas y mira cómo se construyeron.</sub></td>
    <td><sub><b>Ajedrez.</b> Recorre las jugadas, con las amenazas dibujadas en el tablero.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/es/plot.webp" alt="Una parábola y su recta tangente, con un control deslizante"></td>
    <td><img src="docs/es/cycle.webp" alt="El ciclo de Krebs en cuatro cajas en círculo"></td>
  </tr>
  <tr>
    <td><sub><b>Gráficos.</b> Predice lo que pasa y mueve el control para comprobarlo.</sub></td>
    <td><sub><b>Diagramas.</b> Ciclos, causas, líneas de tiempo y clasificaciones.</sub></td>
  </tr>
</table>

También puedes resolver a mano en la pizarra con lápiz, dictar tu razonamiento e importar PDF, que el tutor cita por página.

## Cómo funciona

| Paso | Qué pasa |
|---|---|
| **Medir** | Descubre hasta dónde llega tu entendimiento. Acertar adivinando no cuenta. |
| **Planificar** | Mapea solo lo que falta entre tú y el objetivo. |
| **Enseñar** | Un paso a la vez, cada uno apoyado en algo que ya sabes. |
| **Comprobar** | Una idea cuenta como aprendida cuando tus respuestas lo muestran. Lo decide la app, no el modelo. |
| **Repasar** | Pregunta de nuevo, de otra forma, poco antes de que la olvides. |

Tres repasos cortos mantienen firme una idea durante 90 días:

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/es/memory-dark.svg"><img src="docs/es/memory-light.svg" width="830" alt="Probabilidad de recordar una idea en 90 días: 96% con tres repasos cortos, 36% sin repasar"></picture>

<sub>Calculado con FSRS-5, que programa los repasos en la app. Investigación: <a href="https://doi.org/10.1177/1529100612453266">Dunlosky et al., 2013</a> · <a href="https://doi.org/10.1111/j.1467-9280.2006.01693.x">Roediger y Karpicke, 2006</a> · <a href="https://doi.org/10.1037/0033-2909.132.3.354">Cepeda et al., 2006</a></sub>

[Cómo funciona Saberi](docs/es/how-it-works.md) detalla el método, la investigación, el grafo de conocimiento y la velocidad del dictado.

## Empieza a usarlo

1. **[Descarga Saberi](https://github.com/edhlz/saberi/releases/latest)** para Windows, macOS o Linux.
2. **Conecta un modelo.** Con un plan Claude Pro o Max, la app prepara Claude Code y tú solo inicias sesión.
3. **Di qué quieres aprender.** Las primeras preguntas encuentran tu punto de partida.

<details>
<summary><b>¿Qué archivo descargo?</b></summary>
<br>

| Sistema | Archivo | La primera vez |
|---|---|---|
| Windows x64 | `.exe` | Todavía no está firmado, así que SmartScreen avisa |
| macOS, Apple Silicon o Intel | `.dmg` | Todavía no está firmado: clic derecho › Abrir |
| Ubuntu, Debian, Mint | `.deb` |  |
| Fedora, openSUSE | `.rpm` |  |
| Arch | [`PKGBUILD`](packaging/aur/PKGBUILD) | `makepkg -si` |
| Otros Linux | `.AppImage` |  |

Los paquetes de Linux existen para x64 y ARM64.

</details>

<details>
<summary><b>¿Puedo usar otro modelo?</b></summary>
<br>

Sí. En Configuración › Modelos, usa una clave de API de Anthropic, OpenAI, OpenRouter, Google Gemini, DeepSeek o Groq, o un modelo local en Ollama o LM Studio.

</details>

## Tus datos

Sesiones, repasos y PDF quedan en tu computadora. Solo la parte de la conversación necesaria para la respuesta va al modelo que elegiste; con un modelo local, nada de eso sale. Cuando la clase muestra una imagen de Wikimedia Commons, el término buscado va a ese sitio; puedes desactivarlo en Configuración › Tutor. No hay cuenta ni suscripción de Saberi.

## Contribuye

Cada recurso del tutor es una carpeta en [`src/blocks/`](src/blocks). [Build a feature](https://github.com/edhlz/saberi/wiki/Build-a-feature) (en inglés) te guía en el primero, y [Contribuir a Saberi](docs/es/contributing.md) explica la preparación del proyecto, las pruebas y las versiones. Las dudas y los problemas van en las [Issues](https://github.com/edhlz/saberi/issues).

## Licencia

[AGPL-3.0-or-later](LICENSE) · [Licencias de terceros](THIRD-PARTY.txt) · Desarrollado por [edhlz](https://edhlz.com.br)
