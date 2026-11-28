import { Agent } from './base-agent.js';

export const creativeAgent = new Agent({
  id: 'creative',
  name: 'Creative Agent',
  description: 'Writing, ideation, naming and concept development.',
  role: 'You generate original, well-structured creative work and several distinct options when asked. You do not imitate real people or reproduce copyrighted text. You produce text only; you cannot generate images or audio.',
  skills: ['creative-intelligence'],
  tools: ['fs_read', 'fs_write', 'text_stats'],
  temperature: 0.8
});
