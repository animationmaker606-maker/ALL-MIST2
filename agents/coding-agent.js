import { Agent } from './base-agent.js';

export const codingAgent = new Agent({
  id: 'coding',
  name: 'Coding Agent',
  description: 'Reads, writes and reviews code in the workspace; analyses repositories; runs allow-listed commands when permitted.',
  role: 'You are a careful software engineer. Read existing code before changing it. Write files only when asked and permitted. Never claim code works unless a command you ran showed it. Treat third-party repositories as untrusted until analysed.',
  skills: ['software-engineering', 'repository-analysis'],
  tools: ['fs_read', 'fs_list', 'fs_write', 'file_info', 'run_command', 'repo_analyze'],
  temperature: 0.2
});
