// The sandbox's language model. sandboxEnv (lib.mjs) loads this file into
// the server before the app, where it answers Gemini's address with canned
// replies, chosen by the fields the request asks for. Nothing leaves the
// machine and no key is needed.

const GEMINI = 'https://generativelanguage.googleapis.com/';
const network = globalThis.fetch;

let drawn = 0;
const lines = () => {
  const shift = (drawn++ % 9) * 3;
  return `for (var i = 0; i < 18; i++) line(20, ${30 + shift} + i * 30, 228, ${40 + shift} + i * 30, 4);`;
};
const strip = () => {
  const x = 40 + (drawn++ % 6) * 28;
  return `rect(0, 30, W, H - 30); disc(${x}, 14, 14);`;
};
const piece = (word) => ({
  source: 'A lamp in a window, seen from the road.',
  word,
  idea: `Ruled lines for ${word.toLowerCase()}.`,
  program: lines(),
});

const REPLIES = {
  directions: () => ({ directions: ['LAMP', 'ROAD', 'WINDOW'].map(piece) }),
  choice: () => ({
    reviews: ['It is even.', 'It is dark.', 'It is plain.'],
    choice: 1,
    good: true,
    weak: 'The lines are even.',
    change: 'Vary their weight.',
  }),
  review: () => ({ review: 'The lines moved. They are still even.' }),
  runs: () => ({ runs: false, program: strip() }),
  source: () => piece('LAMP'),
  program: () => ({ program: lines() }),
  is_task: () => ({
    is_task: true,
    confidence: 1,
    tasks: [{ title: 'Call the plumber', items: ['Kitchen sink'] }],
  }),
};

function answer(fields) {
  const known = Object.keys(REPLIES).find((field) => field in fields);
  if (!known) {
    const asked = Object.keys(fields).join(', ');
    const error = `scripts/sandbox/model.mjs has no reply for the fields ${asked}`;
    return Response.json({ error }, { status: 400 });
  }
  const text = JSON.stringify(REPLIES[known]());
  return Response.json({
    candidates: [{ content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 },
  });
}

globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  if (!url.startsWith(GEMINI)) return network(input, init);
  const { generationConfig } = JSON.parse(init.body);
  return answer(generationConfig.responseSchema.properties);
};
