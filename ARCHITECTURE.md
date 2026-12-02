# BullakKayn Coach — Arquitectura de Software

Aplicación local para Windows diseñada para calcular en milisegundos durante **Champ Select** y pantalla de carga:
1. **Forma óptima de Kayn:** Asesino Sombrío (`BLUE`), Rhaast Bruiser (`RED`) o Rhaast Letalidad / Híbrido (`PURPLE`), con porcentaje de confianza y análisis de generación de orbes por línea.
2. **Build ordenada paso a paso + Runas del parche vigente:** secuencia estricta de compra (`starter -> firstCore -> boots -> secondCore -> thirdSlot -> fourthSlot -> fifthSlot`) con estadísticas reales del parche y justificación posicional.
3. **Coach de Macro y Pathing interactivo:** matchup 1v1 temprano en jungla, matriz de gankabilidad cruzada con color de orbes y plan de ruta (`PathingPlan`) renderizado en SVG sobre el minimapa oficial (`map11.png`).

---

## Estructura de carpetas

```text
bullakKayn-coach/
├── data/
│   ├── cache/
│   │   ├── {patchVersion}/              # Snapshot validado del parche activo (ignorado en VCS)
│   │   │   ├── champions.normalized.json
│   │   │   ├── items.normalized.json
│   │   │   ├── runes.normalized.json
│   │   │   └── meta.json                # patchVersion, dataFreshness, minimapUrl, timestamps
│   │   └── last-valid-meraki/           # Último snapshot íntegro de Meraki para fallback
│   ├── champion-tags.json               # Catálogo táctico autogenerado + overrides fusionados
│   ├── champion-tags-overrides.json     # Ajustes manuales curados (nunca se pisan entre parches)
│   ├── engine-weights.json              # Pesos y umbrales declarativos del motor de reglas
│   └── jungle-map-nodes.json            # Coordenadas normalizadas (0..1000) sobre map11.png
├── scripts/
│   └── generateChampionTags.ts          # Inferencia táctica base + fusión inmutable de overrides
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   └── patch-data/route.ts      # Sincronización y exposición de datos del parche vigente
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/                      # Componentes UI de Champ Select y Minimapa SVG (Fase 3)
│   ├── engine/                          # Motor puro determinístico (< 5 ms, sin I/O de red)
│   │   └── types.ts                     # Contratos de dominio estrictos (Fases 1–5)
│   └── lib/                             # Validación Zod, normalizadores, caché y conectores
│       ├── orbResolver.ts               # Resolución exacta de OrbProfile y mapeo de stats
│       ├── patchSync.ts                 # Sincronizador multi-fuente tolerante a fallos
│       └── schemas.ts                   # Esquemas Zod internos y externos
└── vitest.config.ts
```

---

## Decisiones Arquitectónicas Clave

### 1. Ejecución liviana en Windows (`output: 'standalone'`)
- Next.js (App Router) compilado con `output: 'standalone'` permite ejecutar el servidor local con `node .next/standalone/server.js` (~60–100 MB de RAM y ~0% CPU en reposo) y abrir una ventana limpia del navegador (`--app=http://localhost:3000`), evitando duplicar Chromium con Electron mientras corre League of Legends + Vanguard.

### 2. Entrada asimétrica: Enemigos + `mapSide` obligatorios, Aliados opcionales
- El contrato `DraftInput` requiere únicamente los **5 campeones enemigos** y el **lado del mapa** (`'BLUE_SIDE' | 'RED_SIDE'`).
- Los **4 aliados son opcionales**: si quedan vacíos en carga manual rápida, el motor usa un baseline aliado neutro (reparto AD/AP balanceado, frontline media y setup estándar). A medida que se cargan aliados (manualmente o vía LCU en Fase 4), refinan alertas de **Full AD**, **carencia de frontline/engage** y **setup real de gank por línea**.
- `mapSide` gobierna la geometría asimétrica real de la jungla (por ejemplo, pathear hacia Bot implica terminar en Krugs/Red en `BLUE_SIDE`, pero terminar en Gromp/Blue en `RED_SIDE`).

### 3. Capa de datos blindada y tolerante a desfase de parche (Zod + Fallback)
Se combinan tres fuentes públicas con responsabilidades claras:
1. **Riot Data Dragon (`ddragon.leagueoflegends.com`):** fuente de verdad para detectar `patchVersion`, catálogo completo de campeones del parche vigente, costos de oro, bloque `<stats>` actualizado de ítems, árboles de runas e imagen oficial del minimapa (`map11.png`).
2. **CommunityDragon (`raw.communitydragon.org/latest`):** mapeo exacto 1:1 por `championId` numérico (compatible con la LCU, evitando claves heredadas como `"MonkeyKing"` -> `62` o `"Fiddlesticks"` -> `9`) y metadatos actualizados al día del parche desde los binarios del juego.
3. **Meraki Analytics (`cdn.merakianalytics.com` - `lolstaticdata`):** enriquecimiento de posiciones por línea, desglose estructurado de pasivas y atributos secundarios.
- **Resiliencia el día de parche:** si Meraki tarda en actualizarse, falla por red o no supera validación Zod, `patchSync.ts` hidrata campeones e ítems nuevos desde Data Dragon + CommunityDragon, reutiliza `data/cache/last-valid-meraki/` cuando existe y expone `dataFreshness: 'PARTIAL_MERAKI_FALLBACK'` en `meta.json` sin interrumpir la aplicación.

### 4. Resolución explícita de `OrbProfile` y `RoleResolver`
- **`OrbProfile` explícito (`'RED' | 'BLUE' | 'TRANSFORMER' | 'KAYLE_SCALING'`):** no se deduce ciegamente por `attackRange`, preservando excepciones reales del motor de LoL en `champion-tags-overrides.json` (Lillia `325`, Rakan `300`, Nilah `225` -> `RED`; Urgot `350`, Thresh `450` -> `BLUE`; Jayce, Nidalee, Elise, Gnar -> `TRANSFORMER`; Kayle -> `KAYLE_SCALING`).
- **`RoleResolver` + Swap rápido:** dado que la LCU oculta `assignedPosition` para el equipo enemigo (`theirTeam`) durante Champ Select, cada campeón posee `roleWeights` (`0..1`) para inferir la asignación más probable del quinteto rival y permitir intercambiar roles flex en la UI con 1 clic.

### 5. Build lineal ordenada y Minimapa SVG
- **`OrderedBuildPlan`:** secuencia estricta `starter -> firstCore -> boots -> secondCore -> thirdSlot -> fourthSlot -> fifthSlot`, validando grupos de ítems mutuamente excluyentes (*Lifeline*, penetración porcentual) y justificando por qué cada compra ocupa esa posición exacta de tempo.
- **Minimapa interactivo (`0..1000`):** `data/jungle-map-nodes.json` define campamentos de ambos cuadrantes, cangrejos y entradas de gank normalizados para renderizar `PathingPlan` como un `<svg viewBox="0 0 1000 1000">` limpio sobre `map11.png`.

---

## Hoja de Ruta por Fases

- **Fase 1 — Scaffolding + Capa de Datos Blindada del Parche:** contratos TypeScript y Zod, `jungle-map-nodes.json`, `patchSync.ts` resiliente, `generateChampionTags.ts` + overrides curados, endpoint `GET /api/patch-data` y suite TDD en Vitest.
- **Fase 2 — Motor Puro de Decisión (`src/engine/`):** `RoleResolver`, `formScorer` ponderado con trazabilidad y pesos en `engine-weights.json`, `buildEngine` secuencial con runas, y `macroCoach` con generación de `PathingPlan`.
- **Fase 3 — Interfaz Rápida de Champ Select + Minimapa SVG:** selector ágil de draft (`mapSide` + 5 rivales + aliados desplegables + swap de roles), panel de Forma/Confianza/Orbes, línea de tiempo de Build/Runas y minimapa interactivo SVG, validado con Playwright.
- **Fase 4 — Conector Local LCU en Tiempo Real (Windows):** lectura sin `wmic` (`lockfile` directo + fallback `Get-CimInstance`), agente HTTPS aislado exclusivamente para `127.0.0.1`, suscripción WebSocket WAMP -> SSE hacia el navegador, y **modo silencio automático** cuando `gameflow-phase === 'InProgress'`.
- **Fase 5 — Extensión Analítica (`match-v5`) y Briefing Opcional:** sincronización offline bajo demanda de OTPs de alto elo cruzando `championTransform` (`1` Rhaast / `2` Assassin) + arquetipo de ítems para distinguir estadísticamente Kayn Morado, y redacción natural opcional sobre el JSON determinístico.
