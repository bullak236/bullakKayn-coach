import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';

export const FAST_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const CAPABLE_GEMINI_MODEL = 'gemini-3-flash-preview';
export const DEFAULT_GEMINI_MODEL = FAST_GEMINI_MODEL;
export const FALLBACK_GEMINI_MODEL = CAPABLE_GEMINI_MODEL;
export type AiModelTier = 'FAST' | 'CAPABLE';
const MAX_REQUESTS_PER_HOUR = 30;
const MAX_REQUESTS_PER_DAY = 120;

const AiUsageFileSchema = z.object({
  schemaVersion: z.literal(1),
  timestamps: z.array(z.number().int().nonnegative()),
});

export interface AiUsageStatus {
  allowed: boolean;
  usedLastHour: number;
  maxPerHour: number;
  usedLastDay: number;
  maxPerDay: number;
  reason: string | null;
}

export interface AiGenerateOptions {
  systemInstruction?: string;
  prompt: string;
  jsonMode?: boolean;
  timeoutMs?: number;
  maxOutputTokens?: number;
  tier?: AiModelTier;
}

export interface AiProviderAdapter {
  readonly providerName: string;
  isConfigured(): boolean;
  getUsageStatus(): Promise<AiUsageStatus>;
  generateText(options: AiGenerateOptions): Promise<{
    text: string;
    modelUsed: string;
  } | null>;
}

function getAiUsagePath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'ai-usage.json');
}

function extractCandidateText(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: unknown; thought?: unknown }>;
      };
    }>;
  };
  const parts = body.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const cleanParts = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text as string);
  if (cleanParts.length === 0) return null;
  const combined = cleanParts.join('\n').trim();
  return combined || null;
}

export function resolveGeminiModelChain(
  requestedModel?: string,
  tier: AiModelTier = 'FAST'
): string[] {
  const baseChain =
    tier === 'CAPABLE'
      ? [CAPABLE_GEMINI_MODEL, FAST_GEMINI_MODEL]
      : [FAST_GEMINI_MODEL, CAPABLE_GEMINI_MODEL];
  const raw = (requestedModel ?? getRuntimeSecret('GEMINI_MODEL')).trim();
  if (raw && !/^gemini-(1\.5|2\.0|2\.5)-/i.test(raw) && !/^gemini-3\.8-/i.test(raw)) {
    return [raw, ...baseChain.filter((m) => m !== raw)];
  }
  return baseChain;
}

/**
 * Gemini adapter using the verified native `:generateContent` endpoint and
 * strictly sending `GEMINI_API_KEY` (`AQ.` or `AIza`) via the `x-goog-api-key`
 * HTTP header — never in query strings or logs.
 */
export class GeminiProviderAdapter implements AiProviderAdapter {
  readonly providerName = 'gemini';
  private readonly apiKeyOverride?: string;
  private readonly requestedModel?: string;
  private readonly fetchFn: typeof fetch;
  private readonly dataDir?: string;

  constructor(options: {
    apiKey?: string;
    requestedModel?: string;
    fetchFn?: typeof fetch;
    dataDir?: string;
  } = {}) {
    this.apiKeyOverride = options.apiKey;
    this.requestedModel = options.requestedModel;
    this.fetchFn = options.fetchFn ?? fetch;
    this.dataDir = options.dataDir;
  }

  private resolveKey(): string {
    return (this.apiKeyOverride ?? getRuntimeSecret('GEMINI_API_KEY')).trim();
  }

  isConfigured(): boolean {
    return Boolean(this.resolveKey());
  }

  async getUsageStatus(): Promise<AiUsageStatus> {
    const now = Date.now();
    const hourAgo = now - 60 * 60 * 1000;
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const file = await readJsonSafe(
      getAiUsagePath(this.dataDir),
      AiUsageFileSchema,
      { schemaVersion: 1, timestamps: [] }
    );
    const valid = file.timestamps.filter((t) => t >= dayAgo);
    const usedLastHour = valid.filter((t) => t >= hourAgo).length;
    const usedLastDay = valid.length;
    if (usedLastHour >= MAX_REQUESTS_PER_HOUR) {
      return {
        allowed: false,
        usedLastHour,
        maxPerHour: MAX_REQUESTS_PER_HOUR,
        usedLastDay,
        maxPerDay: MAX_REQUESTS_PER_DAY,
        reason: `Alcanzaste el límite local de ${MAX_REQUESTS_PER_HOUR} consultas IA por hora.`,
      };
    }
    if (usedLastDay >= MAX_REQUESTS_PER_DAY) {
      return {
        allowed: false,
        usedLastHour,
        maxPerHour: MAX_REQUESTS_PER_HOUR,
        usedLastDay,
        maxPerDay: MAX_REQUESTS_PER_DAY,
        reason: `Alcanzaste el límite local de ${MAX_REQUESTS_PER_DAY} consultas IA por día.`,
      };
    }
    return {
      allowed: true,
      usedLastHour,
      maxPerHour: MAX_REQUESTS_PER_HOUR,
      usedLastDay,
      maxPerDay: MAX_REQUESTS_PER_DAY,
      reason: null,
    };
  }

  private async recordUsage(): Promise<void> {
    try {
      const now = Date.now();
      const dayAgo = now - 24 * 60 * 60 * 1000;
      const usagePath = getAiUsagePath(this.dataDir);
      await fs.mkdir(path.dirname(usagePath), { recursive: true });
      const file = await readJsonSafe(usagePath, AiUsageFileSchema, {
        schemaVersion: 1,
        timestamps: [],
      });
      const next = file.timestamps.filter((t) => t >= dayAgo);
      next.push(now);
      await atomicWriteJson(usagePath, { schemaVersion: 1, timestamps: next });
    } catch {
      // Non-blocking usage bookkeeping
    }
  }

  async generateText(
    options: AiGenerateOptions
  ): Promise<{ text: string; modelUsed: string } | null> {
    const apiKey = this.resolveKey();
    if (!apiKey) return null;

    const usage = await this.getUsageStatus();
    if (!usage.allowed) return null;

    const models = resolveGeminiModelChain(this.requestedModel, options.tier ?? 'FAST');
    const timeoutMs = options.timeoutMs ?? 12_000;

    for (const model of models) {
      try {
        const body: Record<string, unknown> = {
          contents: [{ role: 'user', parts: [{ text: options.prompt }] }],
          generationConfig: {
            maxOutputTokens: options.maxOutputTokens ?? 1024,
            ...(model === CAPABLE_GEMINI_MODEL
              ? { thinkingConfig: { thinkingBudget: 512 } }
              : {}),
            ...(options.jsonMode
              ? { responseMimeType: 'application/json' }
              : {}),
          },
        };
        if (options.systemInstruction) {
          body.systemInstruction = {
            parts: [{ text: options.systemInstruction }],
          };
        }

        const res = await this.fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
          }
        );

        if (!res.ok) continue;
        const json = await res.json();
        const text = extractCandidateText(json);
        if (text) {
          await this.recordUsage();
          return { text, modelUsed: model };
        }
      } catch {
        // Try fallback model
      }
    }

    return null;
  }
}
