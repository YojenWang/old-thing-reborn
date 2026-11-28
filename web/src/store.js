import {
  exportDesignState,
  mergeDesignState,
  normalizeProject,
  summarizeDiff,
  toggleStep,
} from './model.js';

const KEY_PROJECT = 'bzjt:v1:project';
const KEY_META = 'bzjt:v1:meta';
const KEY_SNAPSHOTS = 'bzjt:v1:snapshots';
const MAX_UNDO = 50;
const MAX_SNAPSHOTS = 10;

const clone = (value) => JSON.parse(JSON.stringify(value));

export class ProjectStore {
  constructor(storage = null) {
    this.storage = storage;
    this.project = null;
    this.snapshots = [];
    this.savedAt = null;
    this.storageError = null;
    this.undoStack = [];
    this.lastChange = null;
    this.load();
  }

  load() {
    if (!this.storage) return;
    try {
      const rawProject = this.storage.getItem(KEY_PROJECT);
      if (rawProject) this.project = normalizeProject(JSON.parse(rawProject));
      const rawMeta = this.storage.getItem(KEY_META);
      if (rawMeta) this.savedAt = JSON.parse(rawMeta).savedAt || null;
      const rawSnapshots = this.storage.getItem(KEY_SNAPSHOTS);
      if (rawSnapshots) {
        const list = JSON.parse(rawSnapshots);
        this.snapshots = Array.isArray(list) ? list.slice(0, MAX_SNAPSHOTS) : [];
      }
    } catch {
      this.storageError = '本机保存的项目无法读取，已回到空白状态。';
      this.project = null;
      this.snapshots = [];
    }
  }

  hasProject() {
    return Boolean(this.project);
  }

  start(project, { keepHistory = false } = {}) {
    const normalized = normalizeProject(project);
    this.project = normalized;
    if (!keepHistory) {
      this.undoStack = [];
      this.lastChange = null;
    }
    this.persist();
    return normalized;
  }

  commit(nextProject, { label = '修改设计' } = {}) {
    if (!this.project) {
      this.start(nextProject);
      return this.project;
    }
    const before = this.project;
    const next = normalizeProject(nextProject);
    next.revision = before.revision + 1;
    next.updatedAt = Date.now();
    this.undoStack.push({ project: clone(before), label });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.project = next;
    this.lastChange = {
      ...summarizeDiff(before, next),
      label,
      at: Date.now(),
    };
    this.persist();
    return next;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  undo() {
    const entry = this.undoStack.pop();
    if (!entry || !this.project) return false;
    const before = this.project;
    const restored = normalizeProject(entry.project);
    restored.revision = before.revision + 1;
    restored.updatedAt = Date.now();
    this.project = restored;
    this.lastChange = {
      ...summarizeDiff(before, restored),
      label: `撤销：${entry.label}`,
      at: Date.now(),
    };
    this.persist();
    return true;
  }

  updateProgress(stepId, done) {
    if (!this.project) return;
    this.project = toggleStep(this.project, stepId, done);
    this.persist();
  }

  saveSnapshot(label) {
    if (!this.project) return null;
    const snapshot = {
      id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: label || `快照 ${this.snapshots.length + 1}`,
      createdAt: Date.now(),
      design: exportDesignState(this.project),
    };
    this.snapshots.unshift(snapshot);
    this.snapshots = this.snapshots.slice(0, MAX_SNAPSHOTS);
    this.persistSnapshots();
    return snapshot;
  }

  restoreSnapshot(id) {
    const snapshot = this.snapshots.find((item) => item.id === id);
    if (!snapshot || !this.project) return false;
    const next = mergeDesignState(this.project, snapshot.design);
    this.commit(next, { label: `恢复「${snapshot.label}」` });
    return true;
  }

  snapshotAsProject(snapshot) {
    if (!snapshot || !this.project) return null;
    return normalizeProject(mergeDesignState(this.project, snapshot.design));
  }

  deleteSnapshot(id) {
    this.snapshots = this.snapshots.filter((item) => item.id !== id);
    this.persistSnapshots();
  }

  clear() {
    this.project = null;
    this.snapshots = [];
    this.savedAt = null;
    this.lastChange = null;
    this.undoStack = [];
    if (!this.storage) return;
    try {
      this.storage.removeItem(KEY_PROJECT);
      this.storage.removeItem(KEY_META);
      this.storage.removeItem(KEY_SNAPSHOTS);
    } catch {
      this.storageError = '本机存储不可用，无法清除。';
    }
  }

  persist() {
    if (!this.storage || !this.project) return false;
    try {
      this.storage.setItem(KEY_PROJECT, JSON.stringify(this.project));
      this.savedAt = Date.now();
      this.storage.setItem(KEY_META, JSON.stringify({ savedAt: this.savedAt }));
      this.storageError = null;
      return true;
    } catch {
      this.storageError = '本机保存失败：存储空间可能已满。设计仍保留在当前页面。';
      return false;
    }
  }

  persistSnapshots() {
    if (!this.storage) return;
    try {
      this.storage.setItem(KEY_SNAPSHOTS, JSON.stringify(this.snapshots));
    } catch {
      this.storageError = '版本快照保存失败：本机存储空间不足。';
    }
  }
}