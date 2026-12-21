export const PROVIDERS = {
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1' },
  anthropic: { name: 'Anthropic', base: 'https://api.anthropic.com/v1' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1' },
  google: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta' },
};

export class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function validateAuth(payload = {}) {
  const { provider, apiKey } = payload && typeof payload === 'object' ? payload : {};
  if (!Object.hasOwn(PROVIDERS, provider)) throw new ApiError('Choose a supported provider.');
  if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 1024 || /[\r\n]/.test(apiKey)) throw new ApiError('Enter your provider key.');
}

export function preparePrompt(payload = {}) {
  const { prompt, format, words, skills } = payload && typeof payload === 'object' ? payload : {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 50000) throw new ApiError('Enter a brief between 1 and 50,000 characters.');
  if (!['Essay opening', 'Email', 'Short story', 'Product copy', 'Custom'].includes(format)) throw new ApiError('Choose a writing format.');
  // Zero means the brief sets its own length.
  if (![0, 100, 250, 500, 1000].includes(words)) throw new ApiError('Choose a supported target length.');
  if (!Array.isArray(skills) || skills.length > 12 || skills.some(s => !s || typeof s !== 'object' || typeof s.name !== 'string' || s.name.length > 100 || typeof s.instructions !== 'string' || !s.instructions.trim() || s.instructions.length > 50000)) throw new ApiError('Check the selected skill instructions (maximum 12 skills, 50,000 characters each).');
  const base = 'Complete the writing brief. Return only the requested writing in Markdown, without commentary about your process. Do not fabricate factual claims; keep invented examples clearly fictional. Follow the brief when it conflicts with stylistic preferences.';
  const system = [base, ...skills.map((s, i) => `Writing skill ${i + 1}: ${s.name}\n${s.instructions}`)].join('\n\n');
  const input = `${prompt.trim()}\n\nFormat: ${format}.${words ? ` Target length: approximately ${words} words.` : ''}`;
  return { system, input };
}

function headers(provider, apiKey) {
  if (provider === 'anthropic') return { 'Content-Type': 'application/json', 'x-api-key': apiKey.trim(), 'anthropic-version': '2023-06-01' };
  return { 'Content-Type': 'application/json', ...(provider === 'google' ? { 'x-goog-api-key': apiKey.trim() } : { Authorization: `Bearer ${apiKey.trim()}` }) };
}

export async function request(url, options, fetcher) {
  let response;
  // Workers supports manual/follow only. Reject 3xx below without sending
  // provider credentials to a redirect destination.
  try { response = await fetcher(url, { ...options, redirect: 'manual' }); }
  catch (error) {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || options.signal?.aborted) throw new ApiError('The request stopped or timed out. Check the provider before running again.', 504);
    throw new ApiError('Could not reach the provider. Check your connection and try again.', 502);
  }
  if (!response.ok) {
    // Provider error bodies can echo credentials or submitted content. Never relay them.
    const messages = { 401: 'The provider rejected this key. Check your entry.', 403: 'This key does not have access to the requested resource.', 404: 'This model was not found. Check the model ID.', 429: 'The provider reports a rate or credit limit. Check your account before retrying.', 400: 'The provider rejected this request. Check the model ID and its text-generation support.' };
    throw new ApiError(messages[response.status] || `The provider returned HTTP ${response.status}. Try again later.`, 502);
  }
  try { return await response.json(); } catch { throw new ApiError('The provider returned an unreadable response.', 502); }
}

export async function listModels(payload, { fetcher = fetch, signal = AbortSignal.timeout(30000) } = {}) {
  validateAuth(payload);
  const { provider, apiKey } = payload && typeof payload === 'object' ? payload : {};
  const base = PROVIDERS[provider].base;
  if (provider === 'anthropic') {
    const models = new Map(), cursors = new Set();
    let cursor;
    do {
      const url = new URL(`${base}/models`); url.searchParams.set('limit', '1000');
      if (cursor) url.searchParams.set('after_id', cursor);
      const data = await request(url.toString(), { headers: headers(provider, apiKey), signal }, fetcher);
      if (!Array.isArray(data?.data) || typeof data.has_more !== 'boolean' || data.data.some(m => typeof m?.id !== 'string' || !m.id)) throw new ApiError('The provider returned an unreadable model list.', 502);
      for (const model of data.data) models.set(model.id, { id: model.id, name: model.display_name || model.id });
      if (!data.has_more) break;
      cursor = data.last_id;
      if (typeof cursor !== 'string' || !cursor || cursors.has(cursor) || cursors.size >= 100) throw new ApiError('The provider returned an incomplete model list.', 502);
      cursors.add(cursor);
    } while (cursor);
    return [...models.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  if (provider === 'google') {
    const models = []; let pageToken;
    do {
      const url = new URL(`${base}/models`); url.searchParams.set('pageSize', '1000');
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const data = await request(url.toString(), { headers: headers(provider, apiKey), signal }, fetcher);
      models.push(...(data.models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => ({ id: m.name.replace(/^models\//, ''), name: m.displayName || m.name })));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return models.sort((a, b) => a.name.localeCompare(b.name));
  }
  const data = await request(`${base}/models`, { headers: headers(provider, apiKey), signal }, fetcher);
  return (data.data || []).filter(m => provider !== 'openrouter' || !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')).map(m => ({ id: m.id, name: m.name || m.id })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function generate(payload, { fetcher = fetch, signal = AbortSignal.timeout(180000) } = {}) {
  validateAuth(payload);
  const { provider, apiKey, model } = payload && typeof payload === 'object' ? payload : {};
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(model)) throw new ApiError('Enter a valid model ID.');
  const { system, input } = preparePrompt(payload);
  const maxTokens = 8192;
  let path, body;
  if (provider === 'openai') {
    path = '/responses'; body = { model, instructions: system, input, max_output_tokens: maxTokens, store: false };
  } else if (provider === 'anthropic') {
    path = '/messages'; body = { model, system, messages: [{ role: 'user', content: input }], max_tokens: maxTokens };
  } else if (provider === 'google') {
    path = `/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`;
    body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: input }] }], generationConfig: { maxOutputTokens: maxTokens } };
  } else {
    path = '/chat/completions'; body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: input }], max_completion_tokens: maxTokens, provider: { allow_fallbacks: false } };
  }
  const data = await request(`${PROVIDERS[provider].base}${path}`, { method: 'POST', headers: headers(provider, apiKey), body: JSON.stringify(body), signal }, fetcher);
  let text, finishReason;
  if (provider === 'openai') {
    text = (Array.isArray(data?.output) ? data.output : []).flatMap(item => Array.isArray(item?.content) ? item.content : []).filter(c => c?.type === 'output_text' && typeof c.text === 'string').map(c => c.text).join('\n');
    finishReason = data?.status === 'incomplete' ? (data?.incomplete_details?.reason || 'incomplete') : data?.status;
  } else if (provider === 'anthropic') {
    text = (Array.isArray(data?.content) ? data.content : []).filter(p => p?.type === 'text' && typeof p.text === 'string').map(p => p.text).join('\n');
    finishReason = data?.stop_reason;
  } else if (provider === 'google') {
    text = (Array.isArray(data?.candidates?.[0]?.content?.parts) ? data.candidates[0].content.parts : []).filter(p => !p?.thought && typeof p?.text === 'string').map(p => p.text).join('\n');
    finishReason = data?.candidates?.[0]?.finishReason;
  } else {
    const content = data?.choices?.[0]?.message?.content;
    text = typeof content === 'string' ? content : (Array.isArray(content) ? content.filter(p => p?.type === 'text' && typeof p.text === 'string').map(p => p.text).join('\n') : '');
    finishReason = data?.choices?.[0]?.finish_reason;
  }
  if (!text?.trim()) throw new ApiError('The provider returned no writing. It may have refused the request or exhausted its reasoning allowance.', 502);
  const truncated = ['length', 'MAX_TOKENS', 'max_tokens', 'max_output_tokens', 'incomplete'].includes(finishReason);
  const incomplete = provider === 'anthropic' ? finishReason !== 'end_turn' || data?.stop_details?.type === 'refusal' : !['completed', 'STOP', 'stop'].includes(finishReason);
  return { text, incomplete: incomplete || truncated };
}
