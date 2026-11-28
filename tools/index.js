import { createFsTools } from './fs-tools.js';
import { createExecTools } from './exec-tools.js';
import { createHttpTools } from './http-tools.js';
import { createMediaTools } from './media-tools.js';
import { createQaTools } from './qa-tools.js';
import { registerPythonTools } from './python-tools.js';
import { createGithubTools } from '../integrations/github/github-tools.js';
import { registerApiTools } from '../integrations/api-tools.js';
import { registerExternalRepoTools } from '../integrations/external-repo-tools.js';

/** Register every first-party tool and integration. Returns a report of what was loaded or skipped. */
export function registerAllTools(registry, { rootDir, workspace, config, env, fetchImpl, logger }) {
  const ctx = { workspace, config, fetchImpl, rootDir };
  for (const def of [
    ...createFsTools(ctx), ...createExecTools(ctx), ...createHttpTools(ctx),
    ...createMediaTools(ctx), ...createQaTools(ctx), ...createGithubTools(ctx)
  ]) registry.register(def);

  return {
    python: registerPythonTools(registry, { rootDir, env, logger }),
    api: registerApiTools(registry, config.apiTools, { config, env, fetchImpl, logger }),
    external: registerExternalRepoTools(registry, config.externalTools, { workspace, env, logger })
  };
}
