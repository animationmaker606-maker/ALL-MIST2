import { AMError } from '../core/errors.js';
import { ContextManager } from '../core/context-manager.js';
import { listClonedRepos, parseGithubUrl } from '../integrations/github/github-tools.js';
import { externalRegistryStatus } from '../integrations/external-repo-tools.js';
import { redact } from '../shared/secrets.js';
import { readJsonBody } from './http-utils.js';

const need = (cond, msg) => { if (!cond) throw new AMError('INVALID_INPUT', msg); };
const isStr = (v, max = 100) => typeof v === 'string' && v.length > 0 && v.length <= max;

/** Build the REST route table. Each handler receives { system, body, params, query } and returns JSON-able data. */
export function buildRoutes(system) {
  const { router, registry, skills, mcp, tasks, permissions, agents, settings, orchestrator } = system;
  const providerOr404 = (id) => {
    const p = system.providers.get(id);
    if (!p) throw new AMError('NOT_FOUND', `Unknown provider: ${id}`);
    return p;
  };

  return [
    ['GET', /^\/api\/health$/, async () => ({ ok: true, name: 'AM-ECOSYSTEM', version: '0.1.0' })],

    ['GET', /^\/api\/state$/, async () => ({
      mockActive: router.isMockActive(),
      defaultProvider: router.defaultProviderId(),
      providers: router.list(),
      counts: { tools: registry.list().length, skills: skills.list().length, agents: agents.size, tasks: tasks.list(1000).length, mcpServers: mcp.status().length },
      permissions: permissions.list(),
      mcp: mcp.status(),
      skillErrors: skills.errors,
      skillToolProblems: skills.validateAgainst(registry),
      toolReport: system.toolReport
    })],

    ['GET', /^\/api\/providers$/, async () => ({ providers: router.list(), fallbackOrder: router.fallbackOrder(), defaultProvider: router.defaultProviderId() })],

    ['PUT', /^\/api\/providers\/([a-z][a-z0-9_-]*)\/key$/, async ({ params, body }) => {
      const p = providerOr404(params[0]);
      need(p.requiresKey, 'This provider does not use an API key');
      need(isStr(body.key, 500) && !/\s/.test(body.key) && body.key.length >= 8, 'key must be 8-500 characters without whitespace');
      p.sessionKey = body.key; // memory only: never written to disk, never returned
      return { id: p.id, configured: true, keySource: 'session' };
    }],
    ['DELETE', /^\/api\/providers\/([a-z][a-z0-9_-]*)\/key$/, async ({ params }) => {
      const p = providerOr404(params[0]);
      p.sessionKey = null;
      return { id: p.id, configured: p.isConfigured(), keySource: p.getApiKey() ? 'environment' : 'none' };
    }],
    ['POST', /^\/api\/providers\/([a-z][a-z0-9_-]*)\/test$/, async ({ params }) => {
      const p = providerOr404(params[0]);
      const started = Date.now();
      try {
        const r = await router.chat({ provider: p.id, messages: [{ role: 'user', content: 'Reply with the single word: ok' }], maxTokens: 16, fallback: false });
        return { ok: true, provider: r.provider, model: r.model, latencyMs: Date.now() - started, mock: r.mock, reply: r.text.slice(0, 80) };
      } catch (err) {
        return { ok: false, provider: p.id, latencyMs: Date.now() - started, error: redact(err.message) };
      }
    }],

    ['GET', /^\/api\/agents$/, async () => ({ agents: [...agents.values()].map((a) => a.describe()) })],

    ['GET', /^\/api\/tools$/, async () => ({ tools: registry.list(), recent: registry.recentInvocations().slice(-20).reverse() })],
    ['POST', /^\/api\/tools\/([a-z][a-z0-9_]*)\/invoke$/, async ({ params, body }) => {
      need(registry.has(params[0]), `Unknown tool: ${params[0]}`);
      const r = await registry.invoke(params[0], body.input ?? {}, { agent: 'ui' });
      return r;
    }],

    ['GET', /^\/api\/mcp$/, async () => ({ servers: mcp.status() })],
    ['POST', /^\/api\/mcp\/([A-Za-z0-9_-]+)\/connect$/, async ({ params }) => ({ server: await mcp.connect(params[0]) })],
    ['POST', /^\/api\/mcp\/([A-Za-z0-9_-]+)\/disconnect$/, async ({ params }) => { await mcp.disconnect(params[0]); return { servers: mcp.status() }; }],

    ['GET', /^\/api\/skills$/, async () => ({ skills: skills.list(), errors: skills.errors, toolProblems: skills.validateAgainst(registry) })],
    ['GET', /^\/api\/skills\/([a-z0-9-]+)$/, async ({ params }) => {
      need(skills.has(params[0]), `Unknown skill: ${params[0]}`);
      return { skill: skills.get(params[0]), body: skills.getBody(params[0]) };
    }],

    ['GET', /^\/api\/repos$/, async () => ({
      cloned: listClonedRepos(system.workspace),
      external: externalRegistryStatus(system.config.externalTools),
      externalReport: system.toolReport.external
    })],
    ['POST', /^\/api\/repos\/analyze$/, async ({ body }) => {
      need(isStr(body.name, 200) && /^[A-Za-z0-9_.-]+$/.test(body.name), 'name must be a folder name under workspace/repos');
      const r = await registry.invoke('repo_analyze', { path: `repos/${body.name}` });
      return r;
    }],
    ['POST', /^\/api\/repos\/info$/, async ({ body }) => {
      need(isStr(body.url, 300), 'url is required');
      const { owner, repo } = parseGithubUrl(body.url);
      return registry.invoke('github_repo_info', { owner, repo });
    }],
    ['POST', /^\/api\/repos\/clone$/, async ({ body }) => {
      need(isStr(body.url, 300), 'url is required');
      parseGithubUrl(body.url);
      return registry.invoke('repo_clone', { url: body.url });
    }],

    ['GET', /^\/api\/tasks$/, async () => ({ tasks: tasks.list(100) })],
    ['GET', /^\/api\/tasks\/([a-f0-9-]{1,36})$/, async ({ params }) => {
      const t = tasks.get(params[0]);
      if (!t) throw new AMError('NOT_FOUND', `Unknown task: ${params[0]}`);
      return { task: t };
    }],

    ['GET', /^\/api\/permissions$/, async () => ({ permissions: permissions.list() })],
    ['POST', /^\/api\/permissions\/(grant|revoke)$/, async ({ params, body }) => {
      need(isStr(body.permission, 20), 'permission is required');
      if (params[0] === 'grant') permissions.grant(body.permission); else permissions.revoke(body.permission);
      return { permissions: permissions.list() };
    }],

    ['GET', /^\/api\/settings$/, async () => ({ settings: settings.get(), defaults: { defaultProvider: system.config.providers.defaultProvider, fallbackOrder: system.config.providers.fallbackOrder } })],
    ['PUT', /^\/api\/settings$/, async ({ body }) => {
      const ids = [...system.providers.keys()];
      if (body.defaultProvider !== undefined) need(body.defaultProvider === 'auto' || ids.includes(body.defaultProvider), 'Unknown defaultProvider');
      if (body.fallbackOrder !== undefined) need(Array.isArray(body.fallbackOrder) && body.fallbackOrder.every((i) => ids.includes(i)), 'fallbackOrder contains an unknown provider');
      for (const key of ['providerModels', 'providerEnabled']) {
        if (body[key] !== undefined) need(typeof body[key] === 'object' && body[key] !== null && Object.keys(body[key]).every((i) => ids.includes(i)), `${key} contains an unknown provider`);
      }
      const saved = settings.update(body);
      router.applyEnabledOverrides();
      return { settings: saved, defaultProvider: router.defaultProviderId() };
    }],

    ['POST', /^\/api\/chat$/, async ({ body }) => {
      need(isStr(body.message, 20000), 'message must be 1-20000 characters');
      const agent = body.agent ?? 'auto';
      need(agent === 'auto' || agents.has(agent), 'Unknown agent');
      need(body.provider === undefined || body.provider === '' || system.providers.has(body.provider), 'Unknown provider');
      need(body.model === undefined || (typeof body.model === 'string' && body.model.length <= 100), 'model must be a string up to 100 characters');
      const conversationId = body.conversationId ?? 'default';
      need(ContextManager.validId(conversationId), 'conversationId must match [A-Za-z0-9_-]{1,64}');
      return orchestrator.run({
        message: body.message, agent, provider: body.provider || undefined, model: body.model || undefined,
        conversationId, fallback: body.fallback !== false
      });
    }]
  ];
}

export { readJsonBody };
