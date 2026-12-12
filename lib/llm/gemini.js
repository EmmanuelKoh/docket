// lib/llm/gemini.js: Gemini generateContent over REST, no SDK (the same request
// the message classifier, now in plugins/message-ingest.js, sent before the seam).
import { GEMINI_API_KEY, GEMINI_MODEL } from '../../config.js';

// JSON Schema (from Zod) -> Gemini's Schema dialect ('OBJECT', 'STRING', ...).
// Throws at translation time on what Gemini's dialect would reject at call time.
export function toGeminiSchema(s) {
  if (!s.type || Array.isArray(s.type) || s.anyOf || s.oneOf || 'const' in s || s.$ref) {
    throw new Error('Gemini schema: unsupported construct (plain types only; see lib/llm/index.js)');
  }
  const out = { type: String(s.type).toUpperCase() };
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  if (s.items) out.items = toGeminiSchema(s.items);
  if (s.enum) out.enum = s.enum;
  if (s.description) out.description = s.description;
  if (s.required?.length) out.required = s.required;
  return out;
}

// A hung call must fail inside the function limit (/ingest's maxDuration is
// 60s), so the caller's failure path runs: messages.deliver releases its
// duplicate claim and the sender's retry prints. The signal covers the body
// read too.
export const TIMEOUT_MS = 45_000;

// images: [{ mimeType, data }] with base64 data, sent after the prompt as
// inline parts (a rendered drawing the model is asked to look at).
// thinking: 'low', 'medium' or 'high' for a model that reasons before it
// answers (Gemini 3's thinkingLevel). Left out, the model's own default
// applies and the request is the same as before the option existed.
// timeoutMs: how long to wait for this call, in place of TIMEOUT_MS. Only a
// caller that is not inside a function's time limit may wait longer (a
// script); the slip's routes keep the default.
// onUsage: called once with the tokens the reply was billed for, as
// { input, output, thinking, cached }, when the provider reports them. It
// is called before the reply is read, so a reply that cannot be used is
// still counted.
export async function generateJson({ jsonSchema, prompt, images, model, temperature, thinking, onUsage, timeoutMs = TIMEOUT_MS }) {
  if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model || GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, ...(images || []).map(inlineData => ({ inlineData }))] }],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json',
            responseSchema: toGeminiSchema(jsonSchema),
            ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}),
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
    const data = await res.json();
    const used = data?.usageMetadata;
    if (used && onUsage) {
      onUsage({
        input: Number(used.promptTokenCount) || 0,
        output: Number(used.candidatesTokenCount) || 0,
        thinking: Number(used.thoughtsTokenCount) || 0,
        cached: Number(used.cachedContentTokenCount) || 0,
      });
    }
    // A long answer can come in several parts: the reply is all of them, in
    // order, without the model's thoughts.
    const candidate = data?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const text = parts.filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('');
    // A candidate that stopped for any reason but the end of its answer
    // (MAX_TOKENS, SAFETY, RECITATION, ...) is cut short: say why, not
    // what the cut-off text fails to parse as.
    const finish = candidate?.finishReason;
    if (finish && finish !== 'STOP') throw new Error(`Gemini stopped before the end of its answer: ${finish}`);
    if (!text) throw new Error('Gemini returned no candidate text');
    return JSON.parse(text);
  } catch (err) {
    if (err?.name === 'TimeoutError') throw new Error(`Gemini timed out after ${timeoutMs / 1000}s`);
    throw err;
  }
}
