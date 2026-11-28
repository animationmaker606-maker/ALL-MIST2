import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { PermissionManager } from './permission-manager.js';
import { ToolRegistry } from './tool-registry.js';
import { SkillLoader } from './skill-loader.js';
import { ContextManager } from './context-manager.js';
import { TaskManager } from './task-manager.js';
import { SettingsStore } from './settings-store.js';
import { ModelRouter } from './model-router.js';
import { McpManager } from './mcp-manager.js';
import { Orchestrator } from './orchestrator.js';
import { createProviders } from '../providers/index.js';
import { registerAllTools } from '../tools/index.js';
import { createAgents } from '../agents/index.js';
import { silentLogger } from '../shared/logger.js';

/**
 * Compose the whole AM system. Everything is injectable (env, fetch, workspace, data dir) so
 * tests can run against temporary folders and stub HTTP servers.
 */
export function createSystem({ rootDir, env = process.env, fetchImpl = globalThis.fetch, workspace, dataDir, logger = silentLogger, providerOverrides, mutateConfig } = {}) {
  const config = loadConfig(rootDir);
  if (mutateConfig) mutateConfig(config); // test hook: adjust loaded config before anything is built from it
  const workspaceRoot = path.resolve(workspace ?? env.AM_WORKSPACE ?? path.join(rootDir, 'workspace'));
  const data = path.resolve(dataDir ?? path.join(rootDir, 'data'));
  fs.mkdirSync(path.join(workspaceRoot, 'repos'), { recursive: true });
  fs.mkdirSync(data, { recursive: true });

  const permissions = new PermissionManager(config.permissions);
  const registry = new ToolRegistry({ permissions, logger });
  const toolReport = registerAllTools(registry, { rootDir, workspace: workspaceRoot, config, env, fetchImpl, logger });

  const settings = new SettingsStore(path.join(data, 'settings.json'));
  const providers = createProviders(config.providers, { env, fetchImpl });
  for (const [id, p] of Object.entries(providerOverrides ?? {})) providers.set(id, p);
  const router = new ModelRouter({ providers, config: config.providers, settings, logger });

  const skills = new SkillLoader(path.join(rootDir, 'skills'));
  skills.loadAll();
  const mcp = new McpManager({ config: config.mcp, registry, permissions, rootDir, logger });
  const tasks = new TaskManager({ storePath: path.join(data, 'tasks.json'), logger });
  const context = new ContextManager();
  const agents = createAgents();
  const orchestrator = new Orchestrator({ agents, router, registry, skillLoader: skills, tasks, context, logger });

  return {
    rootDir, config, workspace: workspaceRoot, dataDir: data, permissions, registry, settings, providers, router,
    skills, mcp, tasks, context, agents, orchestrator, toolReport,
    async shutdown() { await mcp.disconnectAll(); }
  };
}
