import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AMError } from './errors.js';

const MAX_TASKS = 200;

/** Tracks task runs and their steps; optionally persisted to a JSON file (atomic write). */
export class TaskManager {
  #tasks = new Map();

  constructor({ storePath = null, logger } = {}) {
    this.storePath = storePath;
    this.logger = logger;
    if (storePath && fs.existsSync(storePath)) {
      try {
        for (const t of JSON.parse(fs.readFileSync(storePath, 'utf8'))) {
          // A task that was running when the server stopped can never finish.
          if (t.status === 'running' || t.status === 'pending') {
            t.status = 'failed';
            t.error = { code: 'INTERRUPTED', message: 'Server stopped before the task finished' };
          }
          this.#tasks.set(t.id, t);
        }
      } catch (err) {
        logger?.warn(`Could not read task history: ${err.message}`);
      }
    }
  }

  create({ title, input, agent }) {
    const task = {
      id: crypto.randomUUID().slice(0, 8),
      title: String(title).slice(0, 120),
      input: String(input).slice(0, 4000),
      agent,
      status: 'running',
      steps: [],
      result: null,
      error: null,
      createdAt: new Date().toISOString(),
      finishedAt: null
    };
    this.#tasks.set(task.id, task);
    while (this.#tasks.size > MAX_TASKS) this.#tasks.delete(this.#tasks.keys().next().value);
    this.#save();
    return task;
  }

  get(id) { return this.#tasks.get(id) ?? null; }

  addStep(id, step) {
    const t = this.#require(id);
    t.steps.push({ ...step, at: new Date().toISOString() });
    this.#save();
  }

  complete(id, result) {
    const t = this.#require(id);
    t.status = 'completed';
    t.result = result;
    t.finishedAt = new Date().toISOString();
    this.#save();
  }

  fail(id, error) {
    const t = this.#require(id);
    t.status = 'failed';
    t.error = error;
    t.finishedAt = new Date().toISOString();
    this.#save();
  }

  list(limit = 50) {
    return [...this.#tasks.values()].reverse().slice(0, limit).map(({ steps, result, ...summary }) => ({ ...summary, stepCount: steps.length }));
  }

  #require(id) {
    const t = this.#tasks.get(id);
    if (!t) throw new AMError('NOT_FOUND', `Unknown task: ${id}`);
    return t;
  }

  #save() {
    if (!this.storePath) return;
    try {
      fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
      const tmp = `${this.storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify([...this.#tasks.values()], null, 2));
      fs.renameSync(tmp, this.storePath);
    } catch (err) {
      this.logger?.warn(`Could not persist task history: ${err.message}`);
    }
  }
}
