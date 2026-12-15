import assert from 'node:assert/strict';

export function mockVision(t, ...responses) {
  const config = {
    ZHIXU_AI_MODEL: 'fake',
    ZHIXU_AI_BASE_URL: 'https://example.invalid',
    ZHIXU_AI_API_KEY: 'test',
  };
  const original = { ...process.env };
  Object.assign(process.env, config);
  t.after(() => {
    for (const k of Object.keys(config))
      if (original[k] === undefined) delete process.env[k];
      else process.env[k] = original[k];
  });
  t.mock.method(globalThis, 'fetch', async () => {
    const data = responses.shift();
    assert.ok(data, '遇到计划外的模型请求');
    if (data instanceof Response) return data;
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }],
    });
  });
}
