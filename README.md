<p align="center">
  <img src="docs/banner.svg" alt="BullakKayn Coach — Asistente táctico local de Draft, Build Ordenada y Pathing para Kayn" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Zod-Validated-3E67B1?style=flat-square" alt="Zod" />
  <img src="https://img.shields.io/badge/Vitest-76_Tests-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/Riot_LCU_API-Read--Only-D32936?style=flat-square" alt="Riot LCU API Read-Only" />
  <img src="https://img.shields.io/badge/Platform-Windows_Local-0078D6?style=flat-square" alt="Windows Local" />
  <img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="MIT License" />
</p>

## Qué resuelve

Kayn es el único campeón que cambia su identidad completa, sus ítems y su ruta de jungla según los orbes (*Melee* vs *Ranged*) del equipo rival. **BullakKayn Coach** analiza los 5 campeones enemigos (y opcionalmente tus 4 aliados + lado del mapa) desde **Champ Select** en menos de 1 ms, entregando una decisión cerrada de **Forma (`Azul` / `Morado` / `Rojo`)**, **secuencia exacta de compra del slot 1 al 7** y **pathing inicial por orbes** sin depender de servidores externos ni overlays en partida.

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

- **Motor de Forma (`Azul` / `Morado` / `Rojo`):** puntaje ponderado con porcentaje de confianza, desglose trazable por campeón rival/aliado y **alerta de conflicto de orbes** cuando la forma óptima choca con la mayoría de orbes de la composición enemiga.
- **Build estrictamente ordenada paso a paso (`1 → 7`):** secuencia lineal `starter → firstCore → boots → secondCore → thirdSlot → fourthSlot → fifthSlot` adaptada automáticamente al parche vigente (incluyendo ítems activos de Temporada 16 como *Bastionbreaker*, *Endless Hunger* y *Protoplasm Harness*), respetando exclusiones mutuas de *Lifeline* y penetración de armadura.
- **Minimapa interactivo SVG por lado (`Blue Side` / `Red Side`):** pathing inicial numerado, pasos interactivos, alerta de duelos 1v1 tempranos en río/invades y matriz de prioridad de gank por línea (`TOP`, `MID`, `BOT`).
- **Lectura en vivo de Champ Select vía LCU API (solo lectura):** autodescubrimiento multi-disco en Windows (`C:\` a `F:\`, metadata oficial de Riot y fallback CIM sin `wmic`), hidratación instantánea + WebSocket `WAMP` + polling HTTP de respaldo cada `1.5s` que se apaga al 100 % al entrar en partida (**Modo Silencio**). Respeta tus swaps manuales de rol frente a flex picks.
- **Validación offline de Meta OTPs (`match-v5`) y Redactor Opcional:** sincronización bajo demanda (`npm run sync:otp`) con rate-limiter para clasificar partidas reales de OTPs de alto elo (`BLUE` vs `RED` vs `PURPLE`), más un botón opcional de redacción táctica en 4 bullets con fallback determinístico instantáneo si no configurás API keys.

---

## Arquitectura e Ingeniería destacada

- **Motor determinístico puro (`< 1 ms` en caliente):** todo `src/engine/` corre en TypeScript estricto sin dependencias de React ni red, garantizando respuestas instantáneas en `POST /api/analyze`.
- **Calidad verificada por TDD (`76 tests` en `19 archivos` Vitest):** cobertura unitaria y de integración sobre escenarios *Golden Draft*, parser de `lockfile`, mapper progresivo de LCU, máquina de estados del Modo Silencio y clasificador `match-v5`.
- **Sincronización multi-fuente tolerante a desfase (`DDragon + CommunityDragon + Meraki`):** validación estricta con **Zod** y respaldo automático ante campos faltantes o desfases entre parches.
- **`RoleResolver` para flex picks:** cuando LCU no expone roles rivales (SoloQ) o el usuario ingresa campeones manualmente, evalúa permutaciones óptimas de `TOP / JUNGLE / MID / ADC / SUPPORT` y preserva cualquier intercambio manual bloqueado.
- **Empaquetado `standalone` liviano en Windows:** `start-coach.bat` levanta `node .next/standalone/server.js` en `127.0.0.1:3000` sin `wmic` ni procesos residentes ocultos; al cerrar la consola se libera toda la RAM.

Para ver el diagrama de módulos, contratos y flujo de datos completo, consultá [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Instalación y Uso Rápido

### Requisitos
- **Windows 10 / 11**
- **Node.js 20+**

### Pasos
```bash
git clone https://github.com/bullak236/bullakKayn-coach.git
cd bullakKayn-coach
npm install
```

Luego hacé **doble clic en `start-coach.bat`** (la primera ejecución compila automáticamente `.next/standalone` y abre la app en `http://127.0.0.1:3000`).

### Configuración opcional (`.env.local`) y ajuste de pesos
La aplicación funciona al **100 % offline sin ninguna clave**. Si querés habilitar la sincronización manual de partidas reales de OTPs o el redactor opcional de briefing:

1. Copiá `.env.example` como `.env.local` en la raíz del proyecto.
2. Completá `RIOT_API_KEY=` (Personal API Key del Riot Developer Portal) y/o `GEMINI_API_KEY=` (Google AI Studio).
3. Ejecutá `npm run sync:otp` bajo demanda (nunca corre durante una partida).

Si querés ajustar umbrales de escudos, curación o pesos de forma sin tocar código, podés editar directamente `data/engine-weights.json` y `data/champion-tags-overrides.json`.

---

## Aviso legal de Riot Games y Vanguard

**BullakKayn Coach** es una herramienta de análisis **pre-partida de solo lectura**: únicamente consulta el estado local de Champ Select (`GET` sobre `127.0.0.1`) y se silencia por completo durante la partida. No automatiza runas, picks ni compras, no inyecta overlays en DirectX/juego y es 100 % compatible con las políticas de Riot Games y Vanguard.

> *BullakKayn Coach isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.*

---

<details>
<summary><strong>English Summary (International Overview)</strong></summary>

**BullakKayn Coach** is a local-first Windows tactical assistant for **League of Legends** built with **Next.js 15 (standalone)**, **TypeScript**, **Tailwind CSS**, **Zod**, and **Vitest**.

- **Instant Deterministic Decision Engine (`< 1 ms`):** Calculates Kayn's optimal form (**Shadow Assassin / Blue**, **Purple Lethality Rhaast**, or **Bruiser Red Rhaast**), confidence score, orb conflict warnings, and a strictly ordered **7-slot item build** adapted to the active patch.
- **Interactive SVG Jungle Pathing:** Renders numbered clear routes on Summoner's Rift (`map11.png`) for both `BLUE_SIDE` and `RED_SIDE` with early 1v1 river danger alerts.
- **Read-Only LCU Integration + Silent Mode:** Auto-discovers League Client credentials across drives (`C:`–`F:`, Riot metadata, CIM fallback without `wmic`), streams Champ Select picks/hovers via SSE, and shuts down polling completely once `InProgress` starts.
- **Run locally:** `git clone https://github.com/bullak236/bullakKayn-coach.git && cd bullakKayn-coach && npm install`, then launch `start-coach.bat`.

</details>
