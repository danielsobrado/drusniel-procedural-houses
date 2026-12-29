import { LAB } from '../config/labConfig';
import { normalizeProject, type Project } from './Project';

const key = LAB.app.storageKey + '.graphicsRecovery';

export function recoveredProject(): Project | undefined {
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return normalizeProject(JSON.parse(saved));
  } catch (error) {
    console.warn('Could not read the graphics recovery snapshot', error);
  }
  return undefined;
}

export function finishRecovery(): void {
  try {
    sessionStorage.removeItem(key);
  } catch (error) {
    console.warn('Could not remove the graphics recovery snapshot', error);
  }
}

export function restartGraphics(project: Project): void {
  sessionStorage.setItem(key, JSON.stringify(project));
  location.reload();
}
