<p align="center">
  <img src="docs/banner.svg" alt="BullakKayn Coach — Asistente táctico local de Draft, Build Ordenada y Pathing para Kayn" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v1.3.0-38BDF8?style=flat-square" alt="v1.3.0" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Zod-Validated-3E67B1?style=flat-square" alt="Zod" />
  <img src="https://img.shields.io/badge/Vitest-90_Tests-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 90 Tests" />
  <img src="https://img.shields.io/badge/Riot_LCU_API-Read--Only-D32936?style=flat-square" alt="Riot LCU API Read-Only" />
  <img src="https://img.shields.io/badge/Platform-Windows_Local-0078D6?style=flat-square" alt="Windows Local" />
  <img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="MIT License" />
</p>

## Qué resuelve

Kayn es el único campeón que cambia su identidad completa, sus ítems y su ruta de jungla según los orbes (*Melee* vs *Ranged*) del equipo rival. **BullakKayn Coach** analiza los 5 campeones enemigos (y detecta automáticamente a tus 4 aliados + lado del mapa) desde **Champ Select** en menos de 1 ms, entregando una decisión cerrada de **Forma (`Azul` / `Morado` / `Rojo`)**, **secuencia exacta de compra del slot 1 al 7** y **pathing inicial por orbes** sin depender de servidores externos ni overlays en partida.

---

## Instalación paso a paso (para cualquier persona, sin saber programar)

No necesitás usar la consola ni escribir comandos. Seguí estos **3 pasos** por única vez:

### Paso 1: Instalar Node.js LTS
1. Entrá a **[https://nodejs.org](https://nodejs.org)**.
2. Hacé clic en el **botón verde que dice "LTS"** (versión recomendada).
3. Abrí el instalador descargado y apretá **Siguiente → Siguiente → Instalar** a todo sin cambiar nada.

### Paso 2: Descargar BullakKayn Coach
1. Arriba a la derecha en esta misma página de GitHub, hacé clic en el botón verde **`<> Code`**.
2. Elegí la opción **`Download ZIP`**.
3. Buscá el archivo `.zip` en tu carpeta de `Descargas`, hacele **clic derecho → Extraer todo...** y guardalo en una carpeta cómoda (por ejemplo `Documentos\BullakKayn-Coach`).

### Paso 3: Abrir la app con doble clic
1. Entrá a la carpeta que extrajiste y hacé **doble clic en `start-coach.bat`**.
2. **Importante:** la primera vez va a tardar entre **1 y 2 minutos** mientras descarga e instala todo sola automáticamente. Cuando termine, se abrirá la ventana de **BullakKayn Coach** lista para usar junto a tu cliente de LoL. *(Las próximas veces abrirá en menos de 1 segundo).*
3. *(Opcional)* Ejecutá **`crear-acceso-directo.bat`** para crear el acceso directo **BullakKayn Coach** en tu Escritorio con el ícono oficial de las dos guadañas.

<details>
<summary><strong>Instalación con Git (usuarios avanzados)</strong></summary>

```bash
git clone https://github.com/bullak236/bullakKayn-coach.git
cd bullakKayn-coach
npm install
npm run build
```

Luego ejecutá `start-coach.bat` (o `npm start`).

</details>

---

## Cómo mantener la app actualizada

- **Aviso automático:** cuando salga una versión nueva en GitHub Releases, verás una pastilla discreta en el pie de la aplicación (`Actualización vX.Y.Z disponible`).
- **Actualizar en 1 clic:** cerrá la ventana de la app y hacé **doble clic en `actualizar-coach.bat`**. El script descarga los archivos nuevos automáticamente (tanto si usaste `Download ZIP` como `git clone`) **conservando intactos** tu `.env.local`, tu ruta de LoL detectada y el caché local.

---

## Galería visual

### 1. Decisión de Forma, Runas y Build Estrictamente Ordenada (Kayn Azul)
Análisis completo de un draft de rango y escudos (`Darius, Lee Sin, Orianna, Jinx, Lulu`): cierra **Asesino Sombrío (Azul)**, recomienda **Cosecha Oscura** y adelanta **Colmillo de Serpiente (`Serpent's Fang`)** al 2.º slot core por densidad de escudos.

![Decisión de Kayn Azul, Runas y Secuencia Ordenada de Compra](docs/screenshots/01-blue-draft-build.png)

### 2. Minimapa Interactivo SVG y Plan de Macro / 1v1 en Río
Ruta inicial **Top-to-Bot** sobre el minimapa oficial (`map11.png`, espacio `0..1000`), marcando alerta de **Riesgo 1v1** en el cangrejo inferior frente a **Lee Sin** y priorizando **BOT** para alinear ganks con orbes azules.

![Minimapa Interactivo SVG de Pathing y Plan de Macro](docs/screenshots/02-minimap-pathing.png)

### 3. Rhaast (Rojo), Alerta de Conflicto de Orbes y Conexión LCU en Vivo
Detección de **Rhaast Bruiser (Rojo)** frente a tanques/frontline (`Ornn, Graves, Swain, Jinx, Thresh`) con alerta explícita cuando el equipo rival concentra 4 campeones de orbe opuesto, manteniendo el estado **LoL Conectado** vía LCU API.

![Rhaast Rojo con Alerta de Conflicto de Orbes y LCU Conectado](docs/screenshots/03-red-purple-draft.png)

---

## Características principales

- **Orden dinámico de habilidades (1–18):** grilla completa con íconos reales de Q, W, E y R de Kayn (`championFull.json`). Bifurca automáticamente el **nivel 3** entre `Q2 Fast Clear` (recorta ~4–5 s antes del Cangrejo de `2:55`) y `W Early Play` (slow de 90% para gank/invade), aplicando **`3Q → W → Q → E`** en Azul y **`Q → W → E`** en Rojo/Morado.
- **Guía de ejecución del Clear + Benchmarks de Temporada 26:** acoplada 1:1 al minimapa SVG con spawn de `0:55` (Gromp/Krugs `1:07`, Cangrejo `2:55`), subida exacta de habilidad por campamento, uso recomendado de **Smite**, técnica mecánica de cancelación/kiteo y ventana de primer respawn *(solo referencia estática pre-partida; mantiene Modo Silencio en juego)*.
- **Breakpoints de Primer Back:** calcula 3 escalones reales de oro (`temprano`, `estándar`, `con kill`) leyendo el árbol `from` del `firstCore` desde `item-components.normalized.json`.
- **Ventanas de Cooldowns Clave rivales:** extrae desde `championFull.json` los cooldowns reales (rango 1 → máximo) de las 3–4 habilidades más peligrosas contra Kayn (ej. Lulu W, Lee Sin R, Orianna R).
- **Alerta de Smite olvidado (LCU solo lectura):** detecta en Champ Select si sos `JUNGLE` o elegiste a Kayn sin **Aplastar (`spellId 11`)** equipado y muestra una alerta inmediata.
- **Auto-ordenamiento progresivo en vivo (1 a 5 picks):** desde el primer campeón que muestra el enemigo (ej. Aphelios + Seraphine), el solver parcial ubica cada pick directamente en su casillero lógico (`TOP`, `JG`, `MID`, `ADC`, `SUPP`). Si ves un pick fuera de meta (ej. Vayne Top), podés moverlo en 1 clic a un casillero ocupado o vacío y quedará fijado por `championId` mientras entra el resto del draft.
- **Roster aliado inteligente + Swaps en tiempo real:** detecta tu rol y ordena a tus 4 compañeros por su `assignedPosition` real en LCU, reflejando al instante tanto **swaps de línea/posición** como **swaps de campeón** (y usando inferencia automática en personalizadas/bots).
- **Motor de Forma (`Azul` / `Morado` / `Rojo`):** puntaje ponderado con porcentaje de confianza, desglose trazable por campeón y **alerta de conflicto de orbes**.
- **Build estrictamente ordenada paso a paso (`1 → 7`):** secuencia lineal `starter → firstCore → boots → secondCore → thirdSlot → fourthSlot → fifthSlot` adaptada automáticamente al parche vigente (incluyendo ítems activos de Temporada 16 como *Bastionbreaker*, *Endless Hunger* y *Protoplasm Harness*), respetando exclusiones mutuas de *Lifeline* y penetración de armadura.
- **Minimapa interactivo SVG por lado (`Blue Side` / `Red Side`):** pathing inicial numerado, pasos interactivos, alerta de duelos 1v1 tempranos en río/invades y matriz de prioridad de gank por línea (`TOP`, `MID`, `BOT`).
- **Modo Silencio automático en partida:** lectura 100 % local y pasiva en Champ Select; apenas comienza la partida (`InProgress`), el polling se apaga por completo.
- **Validación offline de Meta OTPs (`match-v5`) y Redactor Opcional:** sincronización bajo demanda (`npm run sync:otp`) y redactor opcional de briefing táctico en 4 bullets (con fallback determinístico instantáneo si no configurás API keys).

---

## Arquitectura e Ingeniería destacada

- **Motor determinístico puro (`< 1 ms` en caliente):** todo `src/engine/` corre en TypeScript estricto sin dependencias de React ni red, incluyendo `resolvePartialRoles` ($P(5, k) \le 120$ permutaciones en `< 0.1 ms`) sobre pesos de rol curados para los **173 campeones**.
- **Calidad verificada por TDD (`90 tests` en `22 archivos` Vitest):** cobertura unitaria y de integración sobre escenarios *Golden Draft*, `skillOrderEngine`, `clearGuideEngine` (Temporada 26), `firstBackPlan`, `enemyKeyCooldowns`, chequeo de Smite en LCU, solver parcial con bloqueos manuales por `championId`, swaps de posición/campeón, Modo Silencio, comparador `semver` y clasificador `match-v5`.
- **Sincronización multi-fuente tolerante a desfase (`DDragon + CommunityDragon + Meraki`):** validación estricta con **Zod** y respaldo automático ante campos faltantes entre parches.
- **Empaquetado `standalone` liviano en Windows:** `start-coach.bat` y `actualizar-coach.bat` operan sin `wmic` ni procesos residentes ocultos; al cerrar la consola se libera toda la RAM.

Para ver el diagrama de módulos, contratos y flujo de datos completo, consultá [ARCHITECTURE.md](ARCHITECTURE.md).

### Configuración opcional (`.env.local`) y ajuste de pesos
La aplicación funciona al **100 % offline sin ninguna clave**. Si querés habilitar la sincronización manual de partidas reales de OTPs o el redactor opcional de briefing, copiá `.env.example` como `.env.local` y completá `RIOT_API_KEY=` y/o `GEMINI_API_KEY=`. También podés personalizar pesos en `data/engine-weights.json` y `data/champion-tags-overrides.json`.

---

## Aviso legal de Riot Games y Vanguard

**BullakKayn Coach** es una herramienta de análisis **pre-partida de solo lectura**: únicamente consulta el estado local de Champ Select (`GET` sobre `127.0.0.1`) y se silencia por completo durante la partida. No automatiza runas, picks ni compras, no inyecta overlays en DirectX/juego y es 100 % compatible con las políticas de Riot Games y Vanguard.

> *BullakKayn Coach isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.*

---

<details>
<summary><strong>English Summary (International Overview)</strong></summary>

**BullakKayn Coach v1.3.0** is a local-first Windows tactical assistant for **League of Legends** built with **Next.js 15 (standalone)**, **TypeScript**, **Tailwind CSS**, **Zod**, and **Vitest (90 tests)**.

- **Dynamic Skill Order (1–18) & Season 26 Clear Guide:** Adapts level 3 between `Q2 Fast Clear` and `W Early Play` (`3Q → W → Q → E` for Blue, `Q → W → E` for Red/Purple) and maps camp-by-camp static S26 timers (`0:55` spawn, `1:07` Gromp/Krugs, `2:55` Scuttle), Smite usage, and kiting tips directly onto the SVG pathing route.
- **First Back, Enemy Key Cooldowns & Forgotten Smite Alert:** Extracts real spell cooldowns from `championFull.json`, recipe component breakpoints from `item.json`, and checks local summoner spells via read-only LCU API to warn if Smite (`11`) is missing.

- **Progressive Partial Role Solver (`< 0.1 ms`):** Auto-sorts 1 to 5 enemy picks into logical `TOP / JG / MID / ADC / SUPP` slots as they appear in Champ Select while honoring persistent `championId`-keyed manual locks (e.g. pinning Vayne to Top) and live allied position/champion swaps.
- **Instant Deterministic Decision Engine (`< 1 ms`):** Computes Kayn's optimal form (**Shadow Assassin / Blue**, **Purple Lethality Rhaast**, or **Bruiser Red Rhaast**), confidence score, orb conflict warnings, and a strictly ordered **7-slot item build** adapted to the active patch.
- **Interactive SVG Jungle Pathing & Read-Only LCU Sync:** Renders numbered clear routes on Summoner's Rift (`map11.png`) and streams Champ Select via SSE with automatic **Silent Mode** during `InProgress`.
- **Zero-CLI Setup on Windows:** Install Node.js LTS, extract the repository ZIP, and double-click `start-coach.bat` (auto-installs and builds on first launch; double-click `actualizar-coach.bat` anytime to update).

</details>
