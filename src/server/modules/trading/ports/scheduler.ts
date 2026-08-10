export interface SchedulerPort {
  every(intervalMs: number, task: () => Promise<void>): () => void;
  once?(delayMs: number, task: () => Promise<void>): void;
}
