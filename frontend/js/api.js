const TOKEN_KEY = 'am_api_token';

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function getToken() { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } }
export function setToken(t) { try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ } }

async function request(method, url, body) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Tidak dapat menghubungi server AM');
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'ERROR', data?.error?.message ?? `HTTP ${res.status}`);
  return data;
}

// Every request() call below is checked against the server route table by tests/api-contract.test.js.
export const api = {
  health: () => request('GET', '/api/health'),
  state: () => request('GET', '/api/state'),
  providers: () => request('GET', '/api/providers'),
  setKey: (id, key) => request('PUT', `/api/providers/${id}/key`, { key }),
  clearKey: (id) => request('DELETE', `/api/providers/${id}/key`),
  testProvider: (id) => request('POST', `/api/providers/${id}/test`, {}),
  agents: () => request('GET', '/api/agents'),
  tools: () => request('GET', '/api/tools'),
  invokeTool: (name, input) => request('POST', `/api/tools/${name}/invoke`, { input }),
  mcp: () => request('GET', '/api/mcp'),
  mcpConnect: (name) => request('POST', `/api/mcp/${name}/connect`, {}),
  mcpDisconnect: (name) => request('POST', `/api/mcp/${name}/disconnect`, {}),
  skills: () => request('GET', '/api/skills'),
  skill: (name) => request('GET', `/api/skills/${name}`),
  repos: () => request('GET', '/api/repos'),
  analyzeRepo: (name) => request('POST', '/api/repos/analyze', { name }),
  repoInfo: (url) => request('POST', '/api/repos/info', { url }),
  cloneRepo: (url) => request('POST', '/api/repos/clone', { url }),
  tasks: () => request('GET', '/api/tasks'),
  task: (id) => request('GET', `/api/tasks/${id}`),
  permissions: () => request('GET', '/api/permissions'),
  grant: (permission) => request('POST', '/api/permissions/grant', { permission }),
  revoke: (permission) => request('POST', '/api/permissions/revoke', { permission }),
  settings: () => request('GET', '/api/settings'),
  saveSettings: (patch) => request('PUT', '/api/settings', patch),
  chat: (payload) => request('POST', '/api/chat', payload)
};
