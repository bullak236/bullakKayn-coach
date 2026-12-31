# Changelog

Todos los cambios relevantes de **BullakKayn Coach** se documentan en este archivo siguiendo [Semantic Versioning](https://semver.org/).

## [2.1.0 — en curso] — 2026-12-31

### Agregado
- **Fase 1–3 — Layout y navegación:** fix de superposición de `FormRecommendationCard`, tests E2E de layout multi-resolución, instalación y pin de 3 skills de diseño, rediseño de primera pantalla de Champ Select (`1366×768` sin scroll), nombres de ítems/runas en español (`es_AR`) desde Data Dragon y reorganización de Coach Personal en 5 subpestañas (`Resumen`, `Partidas`, `Mapa`, `Coach IA`, `Herramientas`).
- **Fase 5 — Coach IA de nivel alto (5 capas):**
  - **5.1 Señales calculadas (`matchSignalsEngine.ts`):** por muerte/objetivo (diferencia de oro/nivel, oro sin gastar, tiempo al próximo objetivo, participantes, zona del mapa y pérdida posterior en 90 s), eficiencia de primer clear, calidad de cada recall cancelando `ITEM_UNDO`, conversión de ganks y preparación de objetivos. Cada señal declara precisión explícita (`EXACT_EVENT` / `MINUTE_FRAME_APPROX` / `UNAVAILABLE`). Enriquecimiento retrocompatible de `BUILDING_KILL`, `assistingCount` y `enemyJgLevel`.
  - **5.2 Base de conocimiento de Kayn (`data/kayn-knowledge-base.json` + `kaynKnowledgeBase.ts` + `/api/personal-coach/knowledge`):** 31 entradas cortas, originales y versionadas (`patch`, `source`, `confidence`, `verifiedByUser`) con recuperación selectiva y aprobación local en 1 clic (`data/personal-coach/knowledge-approvals.json`).
  - **5.3 Pool ampliado y anonimizado de OTPs (`otpTimelineSync.ts` + `otpComparisonEngine.ts` + `OtpComparisonPanel.tsx`):** lectura configurable desde `data/kayn-otps.json` (`otpTimelinePoolSize`), etiquetas anónimas `OTP_01..OTP_NN` sin PII de terceros, filtros por forma, jungla rival, parche y lado, y conteo explícito de partidas y jugadores distintos.
  - **5.4 Razonamiento de 3 etapas y verificador estructurado (`coachChatEngine.ts` + `aiProviderAdapter.ts`):** ruteo por tarea (`FAST: gemini-3.1-flash-lite` / `CAPABLE: gemini-3-flash-preview`), pipeline `Analista → Revisor → Verificador determinístico` con `FactLedger` (`metric + matchKey -> exact value`) que rechaza swaps cruzados, números chicos inventados (`1..5`) y `knowledgeId` no autorizados. Tests adversariales dedicados.
  - **5.5 Harness de evaluación (`coachEvalHarness.ts` + `kayn-eval-suite-40.json` + `scripts/evalCoach.ts`):** 40 casos anonimizados con gate de regresión (`npm run eval:coach`), feedback 👍/👎 con motivo (`/api/personal-coach/feedback`, enviando rechazos a `data/personal-coach/eval-cases.json`) y comparación a ciegas A/B contra otra app (`/api/personal-coach/blind-compare`).
- **Fase 6 — 6 funciones nuevas de coaching:**
  - **6.1 Misión de partida (`matchMissionEngine.ts` + `matchMissionStore.ts` + `/api/personal-coach/mission`):** 1 objetivo medible antes de jugar y evaluación automática al detectar una nueva SoloQ (`COMPLETED` / `FAILED` / `NO_DATA`), con racha y % de cumplimiento.
  - **6.2 Debrief de 60 segundos (`debriefEngine.ts`):** las 3 muertes o decisiones más caras de la partida con minuto exacto para revisar en replay.
  - **6.3 Entrenador de decisiones (`decisionTrainerEngine.ts`):** preguntas «¿qué hacés acá?» armadas con situaciones reales de tus partidas y respuestas salidas exclusivamente de entradas aprobadas (`verifiedByUser === true`).
  - **6.4 Fichas de matchup automáticas (`matchupDossierEngine.ts`):** historial propio, referencia OTP, nota propia editable y plan de la base de conocimiento por jungla rival.
  - **6.5 Asistente de pool y bans (`banAssistantEngine.ts`):** peores matchups ponderados por volumen con aviso de muestra chica y desglose de WR por estilo (`BLUE` / `PURPLE` / `RED`).
  - **6.6 Análisis de sesión (`sessionAnalysisEngine.ts`):** rendimiento descriptivo por franja horaria (AR) y por partidas seguidas (`#1`, `#2`, `#3`, `#4+`, hueco ≤ 90 min), sin afirmar causas.
  - Endpoint unificado `GET /api/personal-coach/insights` y 4 paneles integrados en las 5 subpestañas de `PersonalCoachDashboard.tsx`.

## [2.0.0] — 2026-12-31

### Agregado
- **Fase 0 — Cierre y disponibilidad real:** timeouts LCU ampliados (`15 s` historial), detección explícita de métricas que requieren Riot API (`itemTimings`, `skillOrder1To4`, `transformTiming`), guardas de evaluabilidad en rutina/fugas y chequeo ampliado de filtraciones (`tagLine`/`riotIdTagline`).
- **Fase 1 — Claves locales y diagnóstico:** resolución segura de `.env.local` desde la raíz real en standalone (`KAYN_PROJECT_ROOT`), pantalla **Conexiones** (Riot Personal/Dev Key + Gemini `AQ.`/`AIza` vía header `x-goog-api-key`), re-resolución automática de PUUID, pantalla **Diagnóstico** y `secretSafety.test.ts`.
- **Fase 2 — Todos mis datos:** `PersonalCoachRepository` (`JsonFilePersonalCoachRepository`, evaluación JSON vs SQLite documentada en `ARCHITECTURE.md`), `mergeTimelines` + `killerChampionId`/`victimChampionId`, importación histórica paginada y reanudable (`historicalImportJob.ts` + `/api/personal-coach/import`) y evolución de rango/LP por cola (`rankTracker.ts` + `/api/personal-coach/rank-history` + `RankEvolutionChart.tsx`).
- **Fase 3 — Verificación real + Playwright E2E:** validación con 34 partidas reales y timelines completas de `match-v5`, suite E2E `tests/e2e/app.spec.ts` (`channel: 'msedge'`).
- **Fase 4 — Parche 27.1 y temporadas:** `patchDiffDetector.ts` + `/api/patch-diff` en **Diagnóstico**, y separación estricta por temporada (`seasonFilter` / `availableSeasons`).
- **Fase 5 — Comparación contra OTPs (`Cesaroxx` y `Void`):** `otpTimelineSync.ts`, `otpComparisonEngine.ts`, `/api/otp-timelines`, `OtpComparisonPanel.tsx` y overlay discreto `O1–O6` (sin línea falsa) en `MatchMapTelemetry.tsx`.
- **Fase 6 — Coach IA Conversacional:** `aiProviderAdapter.ts` (`gemini-3.1-flash-lite` + fallback `gemini-3-flash-preview` vía `:generateContent` y header `x-goog-api-key`, límite local de uso), `coachMemoryStore.ts`, `coachChatTools.ts`, `coachChatEngine.ts` con verificador anti-alucinación, `CoachChatPanel.tsx` y `coachChatHallucination.test.ts`.
- **Fase 7 — Herramientas para subir el techo:** `DeathReviewQueue.tsx`, `PreGameMatchPlanCard.tsx`, `trendEngine.ts` + `MetricTrendChart.tsx`, `experimentsEngine.ts` + `experimentsStore.ts`, `weeklyReportEngine.ts`, `practiceDiaryStore.ts`, `CeilingToolsPanel.tsx`, scripts opt-in `instalar-arranque-windows.bat` / `desinstalar-arranque-windows.bat` (`start-coach.bat --minimized`) y `autoBackupManager.ts` con restauración probada.
- **Fase 8 — Calidad y escala:** `.github/workflows/ci.yml` (`typecheck`, `test`, `build` 100 % offline) y `FirstUseGuide.tsx`.

## [1.5.0] — 2026-12-30

### Agregado
- **Suite 100 % offline + Captura LCU anonimizada (Fase 0):**
  - Snapshot versionado del parche en `src/test-fixtures/patch/` con loader `patchFixtureLoader.ts` y extensión de `ItemNormalizedStats` (`critChance`, `tenacity`, `baseHealthRegen`, `attackSpeed`, `lifeSteal`, `moveSpeedPercent`, `healShieldPower`) para *Aprendiz de Todo*.
  - `scripts/captureLcuFixtures.ts` (`npm run capture:lcu`) y `src/lib/lcuFixtureSanitizer.ts` de solo lectura, anonimizando Riot IDs, `puuid`, `summonerId`, `accountId` y nombres de terceros, con reporte de cantidad de partidas y presencia real de campos.
- **Modo dedicado `Build Kayn Morado (OTP)` (`src/engine/purpleOtpEngine.ts`):**
  - Pool cerrado del OTP (`Cesaroxx#TNBHD` / `Void#steeI`, sumados a `data/kayn-otps.json`): Huevo Verde (`1103`), Voltaica (`6699`) / Guja Sombría (`3179`), botas (`3047`/`3111`/`3158`/`3009`), Eclipse (`6692`) / Colmillo (`6695`), LDR (`3036`) / Mortal (`3033`) y defensivos (`6333`/`3065`/`3814`).
  - Runas *Sobre la Marcha* (`8021`) + *Reembolso* (`8321`) + *Aprendiz de Todo* (`8316`) o *Perspicacia Cósmica* (`8347`) + `+65 HP base`, disponible incluso con `0–5` enemigos cargados.
  - Selector en header + tarjeta `PurpleOtpAuditCard.tsx` con veredicto (`IDEAL | VIABLE | RIESGOSA`).
- **Coach Personal, Ingesta & Almacenamiento Atómico (Fase 1):**
  - Adaptador aislado de solo lectura `src/lib/lcuAdapter.ts` (preparado para el nuevo cliente de Riot de 2027).
  - Ingesta dual LCU (`summonerId`) + Riot API opcional (`account-v1`/`match-v5` con timeline, `la2`/`americas`, hasta 50 partidas de Kayn con rate-limiter) deduplicada por `platformId + gameId` y con `fieldProvenance`.
  - Almacenamiento atómico local en `data/personal-coach/` (ignorado por Git), captura automática post-partida opcional en servidor (`IN_PROGRESS_SILENT` intacto en partida), post-partida rápida de 10 s y respaldo exportar/importar JSON.
  - Endpoints: `/api/personal-coach/matches`, `/api/personal-coach/matches/[matchKey]`, `/api/personal-coach/settings`, `/api/personal-coach/backup`.
- **Playbook de Runas y Ejecución + Guardián de Parche (Fase 2):**
  - `data/rune-playbooks.json` (27 entradas cubriendo todas las keystones, menores y shards de `AUTO` y `PURPLE_OTP`) sin números escritos a mano en templates (interpolación `{{key}}` desde `numbers` estructurados).
  - `src/engine/runePlaybookEngine.ts` con tabla dinámica compra por compra de *Aprendiz de Todo* (respetando *Calzado Mágico* y sin prometer 10 stacks si la build no llega).
  - `src/engine/patchGuardian.ts` + componente `RunePlaybookPanel.tsx` marcando «sin verificar para este parche» cuando `verifiedPatch` queda atrás.
- **Métricas, Fugas de LP, Rutina 1+2 y Extras (Fase 3):**
  - `src/engine/personalCoachEngine.ts` + `data/coach-benchmarks.json` (editable en local): métricas core (respetando `ITEM_UNDO` y `currentGold` previo a muerte), Fugas de LP (mínimo 10 partidas comparables), Rutina `1+2` con rotación automática al dominar `7/10`, etiquetado de muertes, libreta de matchups, auditoría del recomendador (solo informativo) y alerta de corte tras 3 derrotas seguidas en SoloQ.
  - Endpoints: `/api/personal-coach/summary`, `/api/personal-coach/routine`, `/api/personal-coach/matchups`, `/api/personal-coach/benchmarks`.
- **Telemetría de Mapa y Revisión IA opcional (Fases 4 y 5):**
  - `src/engine/mapTelemetryEngine.ts` + `MatchMapTelemetry.tsx` sobre `map11.png` (`viewBox="0 0 1000 1000"`), ruta early min 1–6 con aviso, campamentos inferidos con confianza (`ALTA | MEDIA | BAJA`), kills/muertes/objetivos y heatmap solo con `≥ 10` partidas.
  - `src/lib/personalAiReview.ts` + `POST /api/personal-coach/ai-review` (sin PII, validación estricta contra números inventados y fallback determinístico).
  - `PersonalCoachDashboard.tsx` y pestañas **`Champ Select` / `Coach Personal`** en `DraftCoachWorkspace.tsx`, con tira discreta de rutina, aviso de corte de sesión y tarjeta rápida del matchup rival.

### Corregido
- Notas de `selectRunePage` en `src/engine/buildEngine.ts`: eliminado el texto incorrecto que afirmaba que *Calzado Mágico* o *Perspicacia Cósmica* adelantan la evolución de la mascota/Smite.
- Aviso legal de Riot actualizado: no se afirma cumplimiento garantizado y se recuerda registrar el proyecto en el Developer Portal de Riot en caso de distribución.

## [1.3.0] — 2026-12-25
- Orden dinámico de habilidades (`1–18`), guía de ejecución de clear con timers de Temporada 26, breakpoints de primer back, cooldowns clave enemigos, alerta de Smite olvidado vía LCU e ícono dual-scythe / PWA manifest / `crear-acceso-directo.bat`.

## [1.2.0] — 2026-12-25
- Auto-ordenamiento progresivo `1..5` enemigos (`resolvePartialRoles`), bloqueos manuales por `championId`, roster aliado en vivo con swaps, `/api/update-check`, `BrandFooter`, `start-coach.bat` plug & play y `actualizar-coach.bat`.

## [1.0.0] — 2026-12-25
- Motor determinístico inicial (`formScorer`, `buildEngine`, `macroCoach`), interfaz táctica + minimapa SVG, integración LCU solo lectura con Modo Silencio y sincronizador offline OTP (`match-v5`).
