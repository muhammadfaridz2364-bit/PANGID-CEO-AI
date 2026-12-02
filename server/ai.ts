import type { AgentId, BuiltinProviderId, ProviderId } from '../shared/types';
import {
  getProviderInfo,
  getProviderModels,
  getProviderRow,
  isBuiltinProvider,
  addTokenUsage,
  addAIRun,
} from './db';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIResult {
  text: string;
  provider: ProviderId;
  model: string;
  usage: { input: number; output: number };
  latencyMs: number;
}

/** Statuses that mean "provider is overloaded right now", not "your key is wrong". */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export class AIError extends Error {
  code: string;
  status?: number;
  retryable: boolean;
  constructor(message: string, code = 'ai_error', status?: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = status !== undefined && RETRYABLE_STATUS.has(status);
  }
}

export interface AICallMeta {
  agentId: AgentId;
  /** chat | task | plan | report | meeting */
  kind: string;
  taskId?: string | null;
}

export interface AICallOptions {
  provider: ProviderId;
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Bila diisi, latensi & token panggilan ini dicatat per agent. */
  meta?: AICallMeta;
}

/** Penyimpanan metrik tidak boleh menggagalkan panggilan AI yang sudah berhasil. */
function recordRun(
  opts: AICallOptions,
  model: string,
  usage: { input: number; output: number },
  latencyMs: number,
): void {
  if (!opts.meta) return;
  try {
    addAIRun({
      agentId: opts.meta.agentId,
      kind: opts.meta.kind,
      taskId: opts.meta.taskId ?? null,
      provider: opts.provider,
      model,
      inputTokens: usage.input,
      outputTokens: usage.output,
      latencyMs,
    });
  } catch {
    /* abaikan: metrik bersifat tambahan */
  }
}

const BASE_URLS: Record<BuiltinProviderId, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
};

export function resolveApiKey(provider: ProviderId): string {
  const row = getProviderRow(provider);
  if (row?.api_key) return row.api_key;
  const info = getProviderInfo(provider);
  return (info?.envKey && process.env[info.envKey]) || '';
}

export function resolveBaseUrl(provider: ProviderId): string {
  const row = getProviderRow(provider);
  const fallback = isBuiltinProvider(provider) ? BASE_URLS[provider] : '';
  return (row?.base_url || fallback).replace(/\/+$/, '');
}

export function resolveModel(provider: ProviderId, override?: string): string {
  if (override && override.trim()) return override.trim();
  const row = getProviderRow(provider);
  if (row?.model) return row.model;
  const info = getProviderInfo(provider);
  if (info?.defaultModel) return info.defaultModel;
  return getProviderModels(provider)[0]?.model ?? '';
}

function describeHttpError(status: number, provider: ProviderId, body: string): string {
  const label = getProviderInfo(provider)?.label ?? provider;
  let detail = body.slice(0, 500);
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') detail = parsed.error;
    else if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    /* keep raw body */
  }
  if (status === 401 || status === 403) {
    return `${label} menolak API key (HTTP ${status}). Periksa kembali API key di AI Settings. ${detail}`;
  }
  if (status === 429) {
    if (/per day|daily|free tier|quota|rate limit exceeded/i.test(detail)) {
      return `${label} kehabisan kuota untuk model ini (HTTP 429). API key tetap valid — ini batas pemakaian akun, bukan masalah key. Ganti model lewat "Muat model" atau tunggu kuota direset. ${detail}`;
    }
    return `${label} membatasi permintaan (HTTP 429 / rate limit). API key tetap diterima. Coba lagi beberapa saat atau ganti model. ${detail}`;
  }
  if (status === 404) {
    return `${label} tidak menemukan model/endpoint (HTTP 404). Pastikan nama model benar — klik "Muat model" untuk melihat model yang tersedia untuk API key ini. ${detail}`;
  }
  if (status === 503) {
    return `${label} sedang sibuk / overload (HTTP 503). API key Anda tidak ditolak — lonjakan beban ini sementara di sisi provider. Coba lagi sebentar, atau pilih model lain lewat "Muat model". ${detail}`;
  }
  if (status >= 500) {
    return `${label} mengalami gangguan sementara di sisi provider (HTTP ${status}). API key tidak ditolak. Coba lagi beberapa saat. ${detail}`;
  }
  return `${label} mengembalikan HTTP ${status}. ${detail}`;
}

const RETRY_DELAYS_MS = [1200, 3500];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

/**
 * POST with automatic retry + backoff for transient provider failures (503/429/5xx).
 * A valid API key must not be reported as broken just because the model is busy.
 */
async function postWithRetry(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<{ res: Response; raw: string }> {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, init);
    const raw = await res.text();
    if (!RETRYABLE_STATUS.has(res.status) || attempt >= RETRY_DELAYS_MS.length) return { res, raw };
    await sleep(RETRY_DELAYS_MS[attempt], signal);
  }
}

/** Single entry point for all AI calls — provider-agnostic. */
export async function callAI(opts: AICallOptions): Promise<AIResult> {
  const info = getProviderInfo(opts.provider);
  if (!info) throw new AIError(`Provider ${opts.provider} tidak ditemukan.`, 'unknown_provider');
  const apiKey = resolveApiKey(opts.provider);
  if (!apiKey) {
    throw new AIError(
      `Provider ${info.label} belum punya API key. Buka AI Settings untuk menghubungkan provider.`,
      'missing_key',
    );
  }
  const model = resolveModel(opts.provider, opts.model);
  if (!model) throw new AIError('Model belum dipilih untuk provider ini.', 'missing_model');

  const started = Date.now();
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const kind = info.kind;
  if (kind === 'gemini') {
    return callGeminiInteractions(opts, apiKey, model, started, timeoutMs);
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

  let attempt: { res: Response; raw: string };
  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    };
    if (opts.provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://pangid-corporation.local';
      headers['X-Title'] = 'PANGID AI OFFICE';
    }
    attempt = await postWithRetry(
      `${resolveBaseUrl(opts.provider)}/chat/completions`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: opts.messages,
          temperature: opts.temperature ?? 0.7,
          max_tokens: opts.maxTokens ?? 4096,
        }),
        signal,
      },
      signal,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('timed out') || message.includes('aborted')) {
      throw new AIError(
        `Permintaan ke ${info.label} melebihi batas waktu (${Math.round(timeoutMs / 1000)} detik). Model mungkin sedang sibuk — coba model lain.`,
        'timeout',
      );
    }
    throw new AIError(
      `Tidak bisa menghubungi ${info.label}: ${message}`,
      'network_error',
    );
  }

  const res = attempt.res;
  const raw = attempt.raw;
  if (!res.ok) throw new AIError(describeHttpError(res.status, opts.provider, raw), 'http_error', res.status);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AIError('Respons provider bukan JSON yang valid.', 'bad_response');
  }

  let text = '';
  let usage = { input: 0, output: 0 };

  const o = data as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    error?: { message?: string };
  };
  if (o.error?.message) throw new AIError(o.error.message, 'provider_error');
  text = (o.choices?.[0]?.message?.content ?? '').trim();
  usage = {
    input: o.usage?.prompt_tokens ?? 0,
    output: o.usage?.completion_tokens ?? 0,
  };
  if (!text) {
    const reason = o.choices?.[0]?.finish_reason ?? 'unknown';
    throw new AIError(`Provider mengembalikan respons kosong (finish_reason: ${reason}).`, 'empty');
  }

  addTokenUsage(opts.provider, usage.input, usage.output);
  const latencyMs = Date.now() - started;
  recordRun(opts, model, usage, latencyMs);
  return { text, provider: opts.provider, model, usage, latencyMs };
}

function flattenForGemini(messages: ChatMessage[]): string {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const convo = messages
    .filter((m) => m.role !== 'system')
    .map((m) => `${m.role === 'assistant' ? 'ASSISTANT' : 'USER'}: ${m.content}`)
    .join('\n\n');
  return [system, convo].filter(Boolean).join('\n\n---\n\n');
}

/** Gemini via the Interactions API (current interface), with flattened history. */
async function callGeminiInteractions(
  opts: AICallOptions,
  apiKey: string,
  model: string,
  started: number,
  timeoutMs: number,
): Promise<AIResult> {
  const base = resolveBaseUrl(opts.provider);
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const input = flattenForGemini(opts.messages);
  const body: Record<string, unknown> = { model, input, store: false };

  const send = (): Promise<{ res: Response; raw: string }> =>
    postWithRetry(
      `${base}/interactions`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal,
      },
      signal,
    );

  let attempt: { res: Response; raw: string };
  try {
    attempt = await send();
    if (!attempt.res.ok && attempt.res.status === 400 && /store|unknown name|invalid json/i.test(attempt.raw)) {
      delete body.store;
      attempt = await send();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('timed out') || message.includes('aborted')) {
      throw new AIError(
        `Permintaan ke Google Gemini melebihi batas waktu (${Math.round(timeoutMs / 1000)} detik). Model mungkin sedang sibuk — coba model lain.`,
        'timeout',
      );
    }
    throw new AIError(`Tidak bisa menghubungi Google Gemini: ${message}`, 'network_error');
  }

  if (!attempt.res.ok) {
    throw new AIError(describeHttpError(attempt.res.status, opts.provider, attempt.raw), 'http_error', attempt.res.status);
  }

  let data: {
    status?: string;
    steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
    usage?: {
      total_input_tokens?: number;
      total_output_tokens?: number;
      prompt_tokens?: number;
      completion_tokens?: number;
    };
    error?: { message?: string };
  };
  try {
    data = JSON.parse(attempt.raw);
  } catch {
    throw new AIError('Respons Gemini bukan JSON yang valid.', 'bad_response');
  }
  if (data.error?.message) throw new AIError(data.error.message, 'provider_error');

  const text = (data.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .filter((c) => c.type === 'text' && c.text)
    .map((c) => c.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new AIError(
      `Gemini mengembalikan respons kosong (status: ${data.status ?? 'unknown'}). Coba model lain.`,
      'empty',
    );
  }

  const usage = {
    input: data.usage?.total_input_tokens ?? data.usage?.prompt_tokens ?? 0,
    output: data.usage?.total_output_tokens ?? data.usage?.completion_tokens ?? 0,
  };
  addTokenUsage(opts.provider, usage.input, usage.output);
  const latencyMs = Date.now() - started;
  recordRun(opts, model, usage, latencyMs);
  return { text, provider: opts.provider, model, usage, latencyMs };
}

/** Ask the provider which models the API key can actually use. */
export async function listModels(provider: ProviderId): Promise<string[]> {
  const info = getProviderInfo(provider);
  if (!info) throw new AIError('Provider tidak ditemukan.', 'unknown_provider');
  const apiKey = resolveApiKey(provider);
  if (!apiKey) throw new AIError('API key belum diisi untuk provider ini.', 'missing_key');
  const base = resolveBaseUrl(provider);
  if (!base) throw new AIError('Base URL provider belum diisi.', 'missing_base_url');
  const signal = AbortSignal.timeout(30_000);

  if (info.kind === 'gemini') {
    const res = await fetch(`${base}/models?pageSize=200`, {
      headers: { 'x-goog-api-key': apiKey },
      signal,
    });
    const raw = await res.text();
    if (!res.ok) throw new AIError(describeHttpError(res.status, provider, raw), 'http_error');
    const data = JSON.parse(raw) as {
      models?: { name: string; supportedGenerationMethods?: string[] }[];
    };
    return (data.models ?? [])
      .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((m) => !m.includes('embedding') && !m.includes('aqa') && !m.includes('image'))
      .sort();
  }

  const res = await fetch(`${base}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal,
  });
  const raw = await res.text();
  if (!res.ok) throw new AIError(describeHttpError(res.status, provider, raw), 'http_error');
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AIError('Daftar model provider bukan JSON yang valid.', 'bad_response');
  }
  return extractModelIds(data);
}

/** OpenAI-compatible, Ollama, dan beberapa gateway memakai bentuk respons berbeda. */
function extractModelIds(data: unknown): string[] {
  const record = data as {
    data?: unknown;
    models?: unknown;
  };
  const rawList = Array.isArray(record?.data)
    ? record.data
    : Array.isArray(record?.models)
      ? record.models
      : Array.isArray(data)
        ? data
        : [];
  const ids = rawList
    .map((item) => {
      if (typeof item === 'string') return item;
      const model = item as { id?: unknown; name?: unknown; model?: unknown };
      const value = model?.id ?? model?.name ?? model?.model;
      return typeof value === 'string' ? value : '';
    })
    .filter(Boolean);
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

export type KeyProbeResult = 'valid' | 'invalid' | 'unknown';

/**
 * Cheap key check against the provider's model listing endpoint. Used to tell
 * "your API key is rejected" apart from "the model is temporarily overloaded".
 */
export async function probeApiKey(provider: ProviderId): Promise<KeyProbeResult> {
  const apiKey = resolveApiKey(provider);
  if (!apiKey) return 'invalid';
  const info = getProviderInfo(provider);
  if (!info) return 'unknown';
  const base = resolveBaseUrl(provider);
  try {
    const res = await fetch(info.kind === 'gemini' ? `${base}/models?pageSize=1` : `${base}/models`, {
      headers: info.kind === 'gemini' ? { 'x-goog-api-key': apiKey } : { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    await res.text();
    if (res.ok) return 'valid';
    if (res.status === 401 || res.status === 403) return 'invalid';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  provider: ProviderId;
  reply?: string;
  error?: string;
  usage?: { input: number; output: number };
  /** True when the provider was busy (503/429/5xx) rather than rejecting the key. */
  transient?: boolean;
  keyValid?: KeyProbeResult;
}

export async function testConnection(
  provider: ProviderId,
  modelOverride?: string,
): Promise<ConnectionTestResult> {
  const model = resolveModel(provider, modelOverride);
  const info = getProviderInfo(provider);
  if (!info) {
    return {
      ok: false,
      latencyMs: 0,
      model,
      provider,
      error: 'Provider tidak ditemukan.',
      transient: false,
      keyValid: 'unknown',
    };
  }

  // Fast preflight: a rejected key must fail in ~1s instead of waiting for a
  // generation timeout, and a valid key must never be reported as broken.
  const keyValid = await probeApiKey(provider);
  if (keyValid === 'invalid') {
    return {
      ok: false,
      latencyMs: 0,
      model,
      provider,
      error: `${info.label} menolak API key (HTTP 401/403). Periksa kembali API key di AI Settings.`,
      transient: false,
      keyValid,
    };
  }

  try {
    const res = await callAI({
      provider,
      model,
      messages: [
        { role: 'system', content: 'You are a connection test probe. Reply with exactly: OK' },
        { role: 'user', content: 'Say OK.' },
      ],
      temperature: 0,
      // Model reasoning (mis. Nemotron) memakai jatah output untuk penalaran sebelum menulis "OK".
      // 24 token membuat probe gagal dengan finish_reason "length" meski model sehat.
      maxTokens: 256,
      // Gemini Interactions calls are slow right now (~75s observed for a real
      // chat), so the probe gets the same budget as a normal AI call.
      timeoutMs: 120_000,
    });
    return {
      ok: true,
      latencyMs: res.latencyMs,
      model: res.model,
      provider,
      reply: res.text.slice(0, 120),
      usage: res.usage,
      keyValid,
    };
  } catch (err) {
    // A timeout means the provider stalled, not that the key was rejected.
    const transient = err instanceof AIError && (err.retryable || err.code === 'timeout');
    return {
      ok: false,
      latencyMs: 0,
      model,
      provider,
      error: err instanceof Error ? err.message : String(err),
      transient,
      keyValid,
    };
  }
}
