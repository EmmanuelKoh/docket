import { generateJson } from '@/lib/llm/gemini.js';

/** The error the model provider's driver really throws for this answer. */
export async function providerError(answer: () => Response): Promise<Error> {
  const { fetch } = globalThis;
  globalThis.fetch = async () => answer();
  try {
    await generateJson({ jsonSchema: { type: 'object' }, prompt: '' });
  } catch (err) {
    return err as Error;
  } finally {
    globalThis.fetch = fetch;
  }
  throw new Error('the provider did not refuse');
}
export const refusal = (status: number, body: string) =>
  providerError(() => new Response(body, { status }));
export const timeout = () =>
  providerError(() => {
    throw new DOMException('The operation was aborted', 'TimeoutError');
  });
