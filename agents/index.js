import { directorAgent } from './director.js';
import { researchAgent } from './research-agent.js';
import { reasoningAgent } from './reasoning-agent.js';
import { codingAgent } from './coding-agent.js';
import { creativeAgent } from './creative-agent.js';
import { mediaAgent } from './media-agent.js';
import { qaAgent } from './qa-agent.js';

export function createAgents() {
  return new Map([directorAgent, researchAgent, reasoningAgent, codingAgent, creativeAgent, mediaAgent, qaAgent].map((a) => [a.id, a]));
}
