import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { toGeminiSchema } from '@/lib/llm/gemini.js';
import { generateObject } from '@/lib/llm/index.js';
import { classifyMessage as classify } from '@/plugins/message-ingest.js';

// Own DATA_DIR subfolder; a fake key and a fixed default model before
// config.js loads, so a developer's .env cannot change the request.
vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/llm-gemini`;
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.GEMINI_MODEL = 'gemini-test-model';
});

beforeEach(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('network access is disabled in tests');
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const TASK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    items: { type: 'ARRAY', items: { type: 'STRING' } },
    ordered: { type: 'BOOLEAN' },
    due: { type: 'STRING' },
    priority: { type: 'STRING', enum: ['low', 'normal', 'high'] },
    quote: { type: 'STRING' },
  },
  required: ['title'],
};
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_task: { type: 'BOOLEAN' },
    confidence: { type: 'NUMBER' },
    tasks: { type: 'ARRAY', items: TASK_SCHEMA },
  },
  required: ['is_task', 'confidence', 'tasks'],
};
const withoutDescriptions = (schema: object) =>
  JSON.parse(
    JSON.stringify(schema, (key, value) =>
      key === 'description' && typeof value === 'string' ? undefined : value,
    ),
  );

const ENVELOPE = {
  text: 'pick up milk tomorrow',
  sender: 'Alice',
  source: 'sms',
  receivedAt: '2026-10-12T15:00:00Z',
};

// The plugin's classifier with the real seam as its ctx.llm.
const classifyMessage = (
  envelope: typeof ENVELOPE,
  opts: { model?: string } = {},
) => classify({ generateObject }, envelope, opts);

// A Gemini generateContent reply whose candidate text is `reply` as JSON.
function geminiReply(reply: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function stubGemini(respond: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond();
  });
  return calls;
}

describe('classifyMessage request', () => {
  it('sends the message, its date and the reply schema to the default model', async () => {
    const calls = stubGemini(() =>
      geminiReply({ is_task: true, confidence: 0.9, tasks: [] }),
    );
    await classifyMessage(ENVELOPE);

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent',
    );
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'test-gemini-key',
    });

    const body = JSON.parse(String(init.body));
    const prompt = body.contents[0].parts[0].text;
    for (const fact of ['2026-10-12', 'Alice', 'sms', ENVELOPE.text]) {
      expect(prompt).toContain(fact);
    }
    expect(withoutDescriptions(body)).toEqual({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    });
  });

  it('images follow the prompt as inline parts; without them the body is unchanged', async () => {
    const calls = stubGemini(() => geminiReply({ ok: true }));
    const schema = z.object({ ok: z.boolean() });
    await generateObject({
      schema,
      prompt: 'Look at this.',
      images: [{ mimeType: 'image/png', data: 'AAAA' }],
    });
    await generateObject({ schema, prompt: 'Look at this.' });
    const [withImage, without] = calls.map((c) =>
      JSON.parse(String(c.init.body)),
    );
    expect(withImage.contents).toEqual([
      {
        parts: [
          { text: 'Look at this.' },
          { inlineData: { mimeType: 'image/png', data: 'AAAA' } },
        ],
      },
    ]);
    expect(without.contents).toEqual([{ parts: [{ text: 'Look at this.' }] }]);
    expect(withImage.generationConfig).toEqual(without.generationConfig);
  });

  it('thinking sets the thinking level, and is left out of the request when not given', async () => {
    const calls = stubGemini(() => geminiReply({ ok: true }));
    const schema = z.object({ ok: z.boolean() });
    await generateObject({ schema, prompt: 'Think.', thinking: 'low' });
    await generateObject({ schema, prompt: 'Think.' });
    const [low, plain] = calls.map((c) => JSON.parse(String(c.init.body)));
    expect(low.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: 'low',
    });
    expect('thinkingConfig' in plain.generationConfig).toBe(false);
  });

  it('reports the tokens a reply was billed for, also when the reply cannot be used', async () => {
    const schema = z.object({ ok: z.boolean() });
    const used: object[] = [];
    const onUsage = (u: object) => used.push(u);
    const usageMetadata = {
      promptTokenCount: 1200,
      candidatesTokenCount: 300,
      thoughtsTokenCount: 4500,
      cachedContentTokenCount: 100,
      totalTokenCount: 6000,
    };
    stubGemini(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: JSON.stringify({ ok: true }) }] } },
            ],
            usageMetadata,
          }),
          { status: 200 },
        ),
    );
    await generateObject({ schema, prompt: 'Count.', onUsage });
    expect(used).toEqual([
      { input: 1200, output: 300, thinking: 4500, cached: 100 },
    ]);

    // no candidate text: the tokens were billed all the same
    stubGemini(
      () =>
        new Response(JSON.stringify({ candidates: [], usageMetadata }), {
          status: 200,
        }),
    );
    await expect(
      generateObject({ schema, prompt: 'Count.', onUsage }),
    ).rejects.toThrow('no candidate text');
    expect(used).toHaveLength(2);

    // a reply with no count, and a caller that does not ask: nothing happens
    stubGemini(() => geminiReply({ ok: true }));
    await generateObject({ schema, prompt: 'Count.', onUsage });
    await generateObject({ schema, prompt: 'Count.' });
    expect(used).toHaveLength(2);
  });

  it('a per-call model overrides GEMINI_MODEL in the URL', async () => {
    const calls = stubGemini(() =>
      geminiReply({ is_task: false, confidence: 0.9, tasks: [] }),
    );
    await classifyMessage(ENVELOPE, { model: 'gemini-other' });
    expect(calls[0].url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-other:generateContent',
    );
  });

  it('a non-2xx reply throws with the status', async () => {
    stubGemini(() => new Response('quota exceeded', { status: 429 }));
    await expect(classifyMessage(ENVELOPE)).rejects.toThrow(
      /429.*quota exceeded/,
    );
  });

  it('gives up after 45 seconds with a plain error, so the caller fails inside the 60s function limit', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      const calls = stubGemini(() =>
        geminiReply({ is_task: false, confidence: 0.9, tasks: [] }),
      );
      await classifyMessage(ENVELOPE);
      expect(timeout).toHaveBeenCalledWith(45_000);
      expect(calls[0].init.signal).toBe(timeout.mock.results[0].value);

      // What fetch throws when that signal fires.
      vi.stubGlobal('fetch', async () => {
        throw new DOMException(
          'The operation was aborted due to timeout',
          'TimeoutError',
        );
      });
      await expect(classifyMessage(ENVELOPE)).rejects.toThrow(/timed out/);
    } finally {
      timeout.mockRestore();
    }
  });

  it('a reply that is not an object throws', async () => {
    stubGemini(() => geminiReply(null));
    await expect(classifyMessage(ENVELOPE)).rejects.toThrow(
      'model reply does not match the schema',
    );
  });
});

describe('classifyMessage reply parsing is lenient per field', () => {
  it('due: null drops due and keeps the task', async () => {
    stubGemini(() =>
      geminiReply({
        is_task: true,
        confidence: 0.9,
        tasks: [{ title: 'Pick up milk', due: null, priority: 'high' }],
      }),
    );
    const verdict = await classifyMessage(ENVELOPE);
    expect(verdict).toEqual({
      is_task: true,
      confidence: 0.9,
      tasks: [{ title: 'Pick up milk', priority: 'high' }],
    });
    expect(verdict.tasks[0].due).toBeUndefined();
  });

  it('a missing tasks array becomes []', async () => {
    stubGemini(() => geminiReply({ is_task: true, confidence: 0.9 }));
    expect(await classifyMessage(ENVELOPE)).toEqual({
      is_task: true,
      confidence: 0.9,
      tasks: [],
    });
  });

  it('a string confidence becomes 0', async () => {
    stubGemini(() =>
      geminiReply({
        is_task: true,
        confidence: '0.9',
        tasks: [{ title: 'Pick up milk' }],
      }),
    );
    expect(await classifyMessage(ENVELOPE)).toEqual({
      is_task: true,
      confidence: 0,
      tasks: [{ title: 'Pick up milk' }],
    });
  });
});

describe('toGeminiSchema', () => {
  const gemini = (schema: z.ZodType) =>
    toGeminiSchema(z.toJSONSchema(schema, { io: 'input' }));
  const unsupported = /unsupported construct/;

  it('throws on .nullable()', () => {
    expect(() => gemini(z.object({ due: z.string().nullable() }))).toThrow(
      unsupported,
    );
  });

  it('throws on a union', () => {
    expect(() =>
      gemini(z.object({ when: z.union([z.string(), z.number()]) })),
    ).toThrow(unsupported);
    expect(() =>
      gemini(
        z.union([
          z.object({ title: z.string() }),
          z.object({ items: z.array(z.string()) }),
        ]),
      ),
    ).toThrow(unsupported);
  });

  it('throws on a literal', () => {
    expect(() => gemini(z.object({ kind: z.literal('task') }))).toThrow(
      unsupported,
    );
  });
});
