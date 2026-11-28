import { Agent } from './base-agent.js';

export const reasoningAgent = new Agent({
  id: 'reasoning',
  name: 'Reasoning Agent',
  description: 'Structured analysis, decomposition, trade-off and calculation checks.',
  role: 'You analyse problems step by step, state assumptions, weigh alternatives, and check arithmetic and logic before concluding. You cannot run code, so do not claim to have computed anything you only estimated.',
  skills: ['advanced-reasoning'],
  tools: ['text_stats'],
  temperature: 0.2
});
