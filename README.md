<p align="center">
  <img src="docs/banner.svg" alt="BullakKayn Coach — Asistente táctico local de Draft, Build Ordenada y Coach Personal para Kayn" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v2.1.0-38BDF8?style=flat-square" alt="v2.1.0" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Zod-Validated-3E67B1?style=flat-square" alt="Zod" />
  <img src="https://img.shields.io/badge/Vitest-176+_Tests_Offline-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest Offline Tests" />
  <img src="https://img.shields.io/badge/Riot_LCU_API-Read--Only-D32936?style=flat-square" alt="Riot LCU API Read-Only" />
  <img src="https://img.shields.io/badge/Platform-Windows_Local-0078D6?style=flat-square" alt="Windows Local" />
  <img src="https://img.shields.io/badge/License-MIT-22C55E?style=flat-square" alt="MIT License" />
</p>

## Qué resuelve

Kayn es el único campeón que cambia su identidad completa, sus ítems y su ruta de jungla según los orbes (*Melee* vs *Ranged*) del equipo rival. **BullakKayn Coach v2.1.0** analiza el draft desde **Champ Select** en menos de 1 ms —en modo **Automático** o modo dedicado **Build Kayn Morado (OTP)**— y suma un **Coach Personal 100 % local** con timelines reales de Riot API, importación histórica reanudable, evolución de LP, pool ampliado anonimizado de OTPs, **Coach IA de 3 etapas con verificador estructurado y 40 casos de evaluación**, misión de partida, debrief de 60 segundos, entrenador de decisiones, fichas de matchup, asistente de bans y análisis de sesión.

> **Nota de escala:** esta app es de uso personal/local. Publicarla para múltiples usuarios en la web requiere registrar el producto en Riot Developer Portal y obtener una **Production API Key**.

---

## Instalación paso a paso (para cualquier persona, sin saber programar)

1. **Instalá Node.js LTS** desde [nodejs.org](https://nodejs.org) (*botón verde LTS* → Siguiente → Instalar).
2. **Descargá el proyecto:** botón verde **`<> Code` → `Download ZIP`** y extraelo en una carpeta cómoda (ej. `Documentos\BullakKayn-Coach`).
3. **Abrí la app:** doble clic en **`start-coach.bat`** (la primera vez instala librerías y compila en ~1–2 min; las siguientes abre en `< 1 s`).
4. *(Opcional)* Ejecutá **`crear-acceso-directo.bat`** para crear el acceso directo **BullakKayn Coach** en tu Escritorio con el ícono oficial de las dos guadañas.

<details>
<summary><strong>Instalación con Git y scripts útiles (usuarios avanzados)</strong></summary>

```bash
git clone https://github.com/bullak236/bullakKayn-coach.git
cd bullakKayn-coach
npm install
npm run build
```

| Script | Qué hace |
| :--- | :--- |
| `npm test` | Corre los **176 tests en 55 archivos** (100 % offline, sin `data/cache/`). |
| `npm run eval:coach` | Corre los **40 casos anonimizados** del harness de evaluación del Coach IA contra el baseline. |
| `npm run typecheck` | Valida TypeScript estricto (`tsc --noEmit`). |
| `npm run capture:lcu` | Captura solo lectura desde tu cliente abierto y anonimiza fixtures para tests. |
| `npm run sync:otp` | Sincroniza offline el meta de OTPs (`match-v5`) si tenés `RIOT_API_KEY`. |

</details>

---

## Cómo mantener la app actualizada

- **Aviso automático:** cuando salga una versión nueva en GitHub Releases, aparece una pastilla discreta en el pie de la app (`Actualización vX.Y.Z disponible`).
- **Actualizar en 1 clic:** cerrá la app y hacé doble clic en **`actualizar-coach.bat`** (conserva intactos `.env.local`, `data/lcu-config.json`, `data/personal-coach/` y el caché).

---

## Galería visual

### 1. Decisión de Forma, Runas y Build Estrictamente Ordenada (Kayn Azul)
![Decisión de Kayn Azul, Runas y Secuencia Ordenada de Compra](docs/screenshots/01-blue-draft-build.png)

### 2. Minimapa Interactivo SVG y Plan de Macro / 1v1 en Río
![Minimapa Interactivo SVG de Pathing y Plan de Macro](docs/screenshots/02-minimap-pathing.png)

### 3. Rhaast (Rojo), Alerta de Conflicto de Orbes y Conexión LCU en Vivo
![Rhaast Rojo con Alerta de Conflicto de Orbes y LCU Conectado](docs/screenshots/03-red-purple-draft.png)

---

## Novedades de v1.5.0

| Módulo | Qué incluye |
| :--- | :--- |
| **Modo `Build Kayn Morado (OTP)`** | Pool cerrado de `Cesaroxx#TNBHD` / `Void#steeI` (`1103`, `6699`/`3179`, `3047`/`3111`/`3158`/`3009`, `6692`/`6695`, `3036`/`3033`, `6333`/`3065`/`3814`) + runas *Sobre la Marcha / Reembolso / Aprendiz de Todo o Perspicacia / +65 HP base*. Funciona desde `0` rivales cargados con `PurpleOtpAuditCard`. |
| **Playbook de Runas + Guardián de Parche** | Fichas expandibles por runa/shard en `data/rune-playbooks.json` sin números hardcodeados en templates (`{{key}}`), badge **«sin verificar para este parche»** cuando `verifiedPatch` queda atrás y **tabla dinámica compra por compra de Aprendiz de Todo** (respetando *Calzado Mágico* y sin prometer 10 stacks si no llega). |
| **Coach Personal (Fase 1 & 3)** | Ingesta dual **LCU sin key** (`summonerId`) + **Riot API opcional** (`la2`/`americas`, hasta 50 partidas de Kayn), deduplicado por `platformId + gameId`, escritura atómica en `data/personal-coach/` (ignorado por Git), captura automática opcional post-partida, respaldo exportar/importar JSON, **Fugas de LP** (mín. 10 partidas), **Rutina `1+2`** con rotación `7/10`, etiquetado de muertes, libreta de matchups, auditoría del recomendador y alerta de corte tras 3 derrotas seguidas en SoloQ. |
| **Telemetría de Mapa (Fase 4)** | `MatchMapTelemetry.tsx` sobre `map11.png` (`viewBox="0 0 1000 1000"`), ruta early min 1–6 con aviso «no es el camino real», campamentos inferidos con confianza (`ALTA/MEDIA/BAJA`), kills/muertes/objetivos y heatmap acumulado solo con `≥ 10` partidas. Sin capa de wards. |
| **Revisión IA opcional (Fase 5)** | `POST /api/personal-coach/ai-review`: recibe únicamente métricas agregadas sin Riot ID, `puuid` ni nombres de terceros; bloquea números inventados y usa fallback determinístico limpio. |
| **Tests 100 % offline + Adaptador LCU 2027** | Snapshot versionado en `src/test-fixtures/patch/` (`113/113` tests sin internet ni `data/cache/`) + `src/lib/lcuAdapter.ts` aislando el acceso al cliente de Riot. |

*(Además se mantienen todas las funciones de v1.0–v1.3: orden de habilidades `1–18`, guía de clear de Temporada 26, primer back por árbol `from`, cooldowns clave enemigos, alerta de Smite olvidado y auto-ordenamiento parcial de roles).*

---

## Arquitectura e Ingeniería destacada

- **Motor determinístico puro (`src/engine/`):** `< 1 ms` sin red ni UI, cubriendo `formScorer`, `buildEngine`, `purpleOtpEngine`, `runePlaybookEngine`, `patchGuardian`, `skillOrderEngine`, `clearGuideEngine`, `macroCoach`, `roleResolver`, `personalCoachEngine` y `mapTelemetryEngine`.
- **Calidad verificada (`113 tests` en `31 archivos` Vitest):** 100 % offline con fixtures versionados en `src/test-fixtures/patch/`.
- **Privacidad total:** todos tus datos personales (`data/personal-coach/`, `data/lcu-config.json`, `data/cache/`, `.env.local`) viven exclusivamente en tu PC y están excluidos en `.gitignore`.

Consultá [ARCHITECTURE.md](ARCHITECTURE.md) y [CHANGELOG.md](CHANGELOG.md) para el detalle técnico completo.

### Configuración opcional (`.env.local`)
La app funciona **sin ninguna API key**. Para habilitar sincronización `match-v5` o redacción opcional con IA, copiá `.env.example` a `.env.local` y completá `RIOT_API_KEY=` y/o `GEMINI_API_KEY=`.

---

## Aviso legal de Riot Games

**BullakKayn Coach** opera únicamente como herramienta de análisis **pre y post partida de solo lectura** (sin lectura de memoria, sin inyección, sin overlays, sin automatización ni escritura en el LCU, y en `IN_PROGRESS_SILENT` durante la partida). Aun así, **no se garantiza el cumplimiento permanente** frente a cambios futuros de políticas o del nuevo cliente anunciado por Riot para 2027. Si distribuís este repositorio públicamente o como servicio, recordá registrar el proyecto en el **Riot Developer Portal**.

> *BullakKayn Coach isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.*

---

<details>
<summary><strong>English Summary (International Overview)</strong></summary>

**BullakKayn Coach v1.5.0** is a local-first Windows tactical assistant for **League of Legends** built with **Next.js 15 (standalone)**, **TypeScript**, **Tailwind CSS**, **Zod**, and **Vitest (113 offline tests)**.

- **AUTO & Dedicated `PURPLE_OTP` Mode:** Supports both the full deterministic draft analyzer (`Blue / Purple / Red`) and the closed Cesaroxx/Void Purple Kayn OTP pool (`Fleet Footwork / Voltaic / Umbral / Cash Back / Jack of All Trades`), usable even with `0–5` enemies entered.
- **Rune Playbook, Jack of All Trades Table & Patch Guardian:** Template-interpolated rune execution guides (`{{key}}` with zero hardcoded digits), dynamic purchase-by-purchase stack tracker respecting Magical Footwear, and automatic «unverified for this patch» alerts.
- **Local Personal Coach & Map Telemetry:** Read-only LCU + optional Riot API ingestion deduplicated by `platformId + gameId`, atomic local storage (`data/personal-coach/`), JSON backup/restore, LP leaks (`≥ 10` matches), `1+2` rotating routine (`7/10` mastery), death tagging, matchup notes, recommender audit, 3-loss SoloQ tilt alert, and SVG map telemetry (`map11.png`).
- **Offline Test Suite & LCU Adapter:** Zero network or cache dependency in Vitest, with all LCU calls isolated behind `src/lib/lcuAdapter.ts` for Riot's 2027 client transition.

</details>
