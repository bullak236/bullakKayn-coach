# BullakKayn Coach — Arquitectura de Software (v1.5.0)

Aplicación local para Windows diseñada para operar en **Champ Select** y **post-partida** (solo lectura, con `IN_PROGRESS_SILENT` durante `InProgress` / `Reconnect`):
1. **Modo Automático (`AUTO`) y Modo `Build Kayn Morado (OTP)`:** forma óptima (`BLUE` / `RED` / `PURPLE`) o pool cerrado OTP (`Cesaroxx#TNBHD` / `Void#steeI`).
2. **Playbook de Runas + Guardián de Parche:** guías interpoladas desde `data/rune-playbooks.json`, tabla dinámica compra por compra de *Aprendiz de Todo* y alertas cuando `verifiedPatch` queda atrás.
3. **Coach Personal y Telemetría de Mapa:** ingesta dual LCU (`summonerId`) + Riot API opcional (`match-v5`), almacenamiento atómico en `data/personal-coach/`, Fugas de LP (`≥ 10` partidas), Rutina `1+2` (`7/10`), extras y mapa SVG (`map11.png`).

---

## Estructura de carpetas

```text
bullakKayn-coach/
├── assets/                          # SVG maestro del ícono dual-scythe
├── data/
│   ├── cache/                       # Caché por parche (ignorado por Git)
│   ├── personal-coach/              # Historial crudo/normalizado, rutina, notas y respaldo (ignorado por Git)
│   ├── champion-tags.json           # Catálogo táctico generado + overrides
│   ├── champion-tags-overrides.json # Ajustes curados y casos borde de orbes
│   ├── coach-benchmarks.json        # Techos high elo y deltas de escalón editables
│   ├── engine-weights.json          # Pesos y umbrales declarativos del motor
│   ├── jungle-map-nodes.json        # Nodos normalizados (0..1000) sobre map11.png
│   ├── kayn-clear-guides.json       # Guía mecánica y timers estáticos S26
│   ├── kayn-otps.json               # Lista curada de OTPs (incluye Cesaroxx#TNBHD y Void#steeI)
│   └── rune-playbooks.json          # Playbooks con valores en `numbers` + placeholders `{{key}}`
├── scripts/
│   ├── buildIcons.mjs               # Generación de .ico multi-res y PNGs
│   ├── captureLcuFixtures.ts        # Captura solo lectura y anonimización LCU (npm run capture:lcu)
│   ├── generateChampionTags.ts      # Generador de tags tácticos
│   ├── prepareStandalone.mjs        # Copia .next/static y public a .next/standalone
│   ├── syncOtpStats.ts              # Sync offline match-v5 OTPs
│   └── syncPatch.ts                 # Sync DDragon + CDragon + Meraki
└── src/
    ├── app/
    │   ├── api/
    │   │   ├── analyze/route.ts
    │   │   ├── coach-briefing/route.ts
    │   │   ├── lcu-stream/route.ts
    │   │   ├── otp-stats/route.ts & sync/route.ts
    │   │   ├── patch-data/route.ts
    │   │   ├── update-check/route.ts
    │   │   └── personal-coach/      # matches, matches/[matchKey], settings, backup, summary, routine, matchups, benchmarks, ai-review
    │   ├── layout.tsx, manifest.ts, page.tsx, icon.svg, favicon.ico
    ├── components/                  # Workspace Champ Select + PersonalCoachDashboard + MatchMapTelemetry + RunePlaybookPanel + PurpleOtpAuditCard
    ├── engine/                      # 100 % puro, determinístico, sin red ni React
    │   ├── analyzeDraft.ts, buildEngine.ts, clearGuideEngine.ts, formScorer.ts
    │   ├── macroCoach.ts, mapTelemetryEngine.ts, patchGuardian.ts, personalCoachEngine.ts
    │   ├── purpleOtpEngine.ts, roleResolver.ts, runePlaybookEngine.ts, skillOrderEngine.ts, types.ts
    ├── lib/                         # Adaptadores, schemas Zod, almacenamiento atómico, sanitizador LCU, IA opcional
    │   ├── lcuAdapter.ts            # Frontera aislada solo lectura para el cliente 2027 de Riot
    │   ├── lcuClient.ts, lcuWatcher.ts, lcuMapper.ts, lcuFixtureSanitizer.ts
    │   ├── personalAutoCapture.ts, personalCoachSchemas.ts, personalCoachStore.ts, personalMatchIngest.ts, personalAiReview.ts
    │   └── championTags.ts, clearGuides.ts, coachBenchmarks.ts, coachBriefing.ts, dataDir.ts, engineWeights.ts, mapNodes.ts, orbResolver.ts, otpClassifier.ts, patchSync.ts, riotOtpSync.ts, runePlaybooks.ts, schemas.ts, updateChecker.ts
    └── test-fixtures/               # Snapshot versionado offline (`patch/`) y muestra sintética LCU (`lcu/`)
```

---

## Principios clave

- **Separación estricta de datos personales:** `data/personal-coach/` y `data/lcu-config.json` usan `resolveProjectDataDir()` y están excluidos de Git. Las escrituras usan archivo temporal + `rename` atómico.
- **Evaluación JSON vs SQLite (Fase 2 v2.0):** se mantiene almacenamiento atómico en JSON detrás de la interfaz `PersonalCoachRepository` (`src/lib/personalCoachRepository.ts`) en vez de migrar a SQLite. Razón técnica: `better-sqlite3` exige compilación nativa C++ (`node-gyp`) en Windows (rompe el arranque simple `start-coach.bat` para usuarios no técnicos) y `node:sqlite` sigue siendo experimental en Node 24 y no está garantizado en Next.js standalone sobre Node 20/22 LTS. Con menos de 1.000 partidas Kayn + payloads crudos por archivo en `raw/`, la lectura tarda `< 5 ms`, es 100 % portable y facilita respaldos/restauración.
- **Deduplicado seguro entre fuentes:** clave única `platformId + gameId`. Nunca se cruza `puuid` entre LCU y Riot API. Campo ausente es `null`, nunca `0`. Al hacer merge, `mergeTimelines` enriquece la timeline LCU con eventos exclusivos de Riot API (`ITEM_PURCHASED`, `ITEM_UNDO`, `SKILL_LEVEL_UP`, `CHAMPION_TRANSFORM`).
- **Importación histórica y rango/LP:** `historicalImportJob.ts` pagina `match-v5` con checkpoint reanudable y rate-limiter (`<= 20 req/s`, `<= 100 req/2min`, `429 Retry-After`); `rankTracker.ts` guarda fotos deduplicadas de `league-v4` (`RANKED_SOLO_5x5` / `RANKED_FLEX_SR`) con `totalLpIndex`.
- **Tests 100 % offline:** los 31 archivos / 113 tests consumen `src/test-fixtures/patch/` sin llamadas de red ni dependencia de `data/cache/`.
- **Adaptador LCU listo para 2027:** todo acceso al cliente local pasa por `LcuClientAdapter` (`src/lib/lcuAdapter.ts`), manteniendo `IN_PROGRESS_SILENT` inalterable durante la partida.
- **Playbooks verificables por parche:** ningún número de balance se escribe a mano en las plantillas de `data/rune-playbooks.json`; todo se interpola desde `numbers` y se marca «sin verificar para este parche» cuando `verifiedPatch` difiere del parche activo.
- **Revisión IA opcional sin PII:** `aiProviderAdapter.ts` centraliza el acceso a Gemini (`:generateContent`, header `x-goog-api-key`, formatos `AQ.` y `AIza`, límite de uso local y fallback determinístico). `coachChatEngine.ts` valida cada número y `matchKey` citado contra los datos de herramientas (`coachChatHallucination.test.ts`).
- **Escala futura y Riot API:** todo el acceso a datos personales vive detrás de la interfaz `PersonalCoachRepository` (`src/lib/personalCoachRepository.ts`). Evolucionar hacia una web multi-usuario NO se construye aquí porque requiere registrar el producto en el Riot Developer Portal y obtener una **Production API Key**.
- **Base de conocimiento + Señales + Eval Harness (Fase 5 v2.1):**
  - `src/engine/matchSignalsEngine.ts` calcula señales por muerte/objetivo, primer clear, recalls (`ITEM_UNDO`), conversión de ganks y preparación de objetivos, declarando precisión explícita (`EXACT_EVENT` / `MINUTE_FRAME_APPROX` / `UNAVAILABLE`).
  - `data/kayn-knowledge-base.json` + `src/engine/kaynKnowledgeBase.ts` + `/api/personal-coach/knowledge` proveen 31 entradas cortas y versionadas con aprobación local en `data/personal-coach/knowledge-approvals.json`.
  - `src/lib/otpTimelineSync.ts` generaliza el pool a una muestra configurable de `data/kayn-otps.json` (`otpTimelinePoolSize`) con etiquetas anonimizadas (`OTP_01..OTP_NN`).
  - `src/lib/coachChatEngine.ts` ejecuta el pipeline `Analista → Revisor → Verificador determinístico` (`FactLedger` por `metric + matchKey`), con ruteo por tarea en `src/lib/aiProviderAdapter.ts` (`FAST: gemini-3.1-flash-lite`, `CAPABLE: gemini-3-flash-preview`).
  - `src/engine/coachEvalHarness.ts` + `src/test-fixtures/eval/kayn-eval-suite-40.json` + `scripts/evalCoach.ts` (`npm run eval:coach`) validan 40 casos anonimizados contra `eval-baseline.json`, junto a feedback 👍/👎 (`/api/personal-coach/feedback`) y comparación a ciegas (`/api/personal-coach/blind-compare`).
- **6 funciones nuevas de coaching (Fase 6 v2.1):**
  - `matchMissionEngine.ts` + `matchMissionStore.ts` + `/api/personal-coach/mission`, `debriefEngine.ts`, `decisionTrainerEngine.ts`, `matchupDossierEngine.ts`, `banAssistantEngine.ts`, `sessionAnalysisEngine.ts` y endpoint unificado `/api/personal-coach/insights`.
- **Contrato compartido de Corpus y Modelos (Etapa 1–2):**
  - `src/engine/corpusFeatures.ts` (`FEATURE_SCHEMA_VERSION = 1`, checksum SHA-256 canónico) + `src/test-fixtures/corpus/golden-features.json` definen features estrictamente causales (pre-draft sin `championTransform`, frames por minuto, eventos clave y cuantización `uint8`).
  - El worker recolector privado (`corpus-worker/`) está estrictamente excluido por `.gitignore` y `secretSafety.test.ts` del repositorio público.
- **CI y verificación:** `.github/workflows/ci.yml` corre `typecheck`, `test` (100 % offline + `secretSafety.test.ts`) y `build` en cada push/PR a `main`. Playwright E2E (`tests/e2e/app.spec.ts` y `tests/e2e/layout.spec.ts`) valida las 4 pestañas y layouts multi-resolución contra el servidor standalone.
