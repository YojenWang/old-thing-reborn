import { normalizeConcept, conceptDiff } from './concept-model.js';

const KEY_CONCEPT = 'bzjt:v1:concept';
const MAX_UNDO = 30;
const MAX_VERSIONS = 8;
const clone = (value) => JSON.parse(JSON.stringify(value));
const stepSignature = (concept) => concept.steps.map((step) => `${step.id}:${step.title}:${step.body}`).join('|');

export class ConceptStore {
  constructor(storage = null) {
    this.storage = storage;
    this.concept = null;
    this.origin = null;
    this.revision = 0;
    this.versions = [];
    this.progress = {};
    this.savedAt = null;
    this.storageError = null;
    this.undoStack = [];
    this.lastChange = null;
    this.load();
  }

  load() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(KEY_CONCEPT);
      if (!raw) return;
      const data = JSON.parse(raw);
      this.concept = normalizeConcept(data.concept);
      this.origin = data.origin ? normalizeConcept(data.origin) : clone(this.concept);
      this.revision = Number.isFinite(data.revision) ? data.revision : 1;
      this.versions = Array.isArray(data.versions) ? data.versions.slice(0, MAX_VERSIONS) : [];
      this.progress = data.progress && typeof data.progress === 'object' ? data.progress : {};
      this.savedAt = data.savedAt || null;
    } catch {
      this.storageError = '本机保存的 AI 方案无法读取，已回到空白状态。';
      this.concept = null;
      this.origin = null;
      this.versions = [];
    }
  }

  hasConcept() {
    return Boolean(this.concept);
  }

  start(concept, { label = '生成 AI 方案' } = {}) {
    const normalized = normalizeConcept(concept);
    this.concept = normalized;
    this.origin = clone(normalized);
    this.revision = 1;
    this.versions = [];
    this.progress = {};
    this.undoStack = [];
    this.lastChange = { lines: [], hasChanges: false, label, at: Date.now() };
    this.persist();
    return normalized;
  }

  commit(next, { label = '修改 AI 方案' } = {}) {
    if (!this.concept) return this.start(next, { label });
    const before = this.concept;
    const normalized = normalizeConcept(next, before.source);
    normalized.stepsStale = next.stepsStale === true;
    const stepsChanged = stepSignature(before) !== stepSignature(normalized);
    this.undoStack.push({ concept: clone(before), progress: clone(this.progress), label });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    if (stepsChanged) this.progress = {};
    this.concept = normalized;
    this.revision += 1;
    this.lastChange = {
      ...conceptDiff(before, normalized),
      label,
      at: Date.now(),
    };
    this.persist();
    return normalized;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  undo() {
    const entry = this.undoStack.pop();
    if (!entry || !this.concept) return false;
    const before = this.concept;
    const restored = normalizeConcept(entry.concept, entry.concept.source);
    this.concept = restored;
    this.progress = entry.progress && typeof entry.progress === 'object' ? clone(entry.progress) : {};
    this.revision += 1;
    this.lastChange = {
      ...conceptDiff(before, restored),
      label: `撤销：${entry.label}`,
      at: Date.now(),
    };
    this.persist();
    return true;
  }

  resetToOrigin() {
    if (!this.origin || !this.concept) return false;
    this.commit(this.origin, { label: '恢复初始 AI 结构' });
    return true;
  }

  saveVersion(label) {
    if (!this.concept) return null;
    const version = {
      id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: label || `方案 ${this.versions.length + 1}`,
      createdAt: Date.now(),
      concept: clone(this.concept),
    };
    this.versions.unshift(version);
    this.versions = this.versions.slice(0, MAX_VERSIONS);
    this.persist();
    return version;
  }

  restoreVersion(id) {
    const version = this.versions.find((item) => item.id === id);
    if (!version) return false;
    this.commit(version.concept, { label: `恢复「${version.label}」` });
    return true;
  }

  updateProgress(stepId, done) {
    if (!this.concept) return;
    if (done) this.progress[stepId] = true;
    else delete this.progress[stepId];
    this.persist();
  }

  clear() {
    this.concept = null;
    this.origin = null;
    this.revision = 0;
    this.versions = [];
    this.progress = {};
    this.undoStack = [];
    this.lastChange = null;
    this.savedAt = null;
    if (!this.storage) return;
    try {
      this.storage.removeItem(KEY_CONCEPT);
    } catch {
      this.storageError = '本机存储不可用，无法清除方案。';
    }
  }

  persist() {
    this.savedAt = Date.now();
    if (!this.storage || !this.concept) return;
    try {
      this.storage.setItem(KEY_CONCEPT, JSON.stringify({
        concept: this.concept,
        origin: this.origin,
        revision: this.revision,
        versions: this.versions,
        progress: this.progress,
        savedAt: this.savedAt,
      }));
      this.storageError = null;
    } catch {
      this.storageError = 'AI 方案保存失败：本机存储空间可能已满。方案仍保留在当前页面。';
    }
  }
}