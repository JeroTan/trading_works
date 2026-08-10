export interface SchedulerPort {
  every(intervalMs: number, task: () => Promise<void>): () => void;
}
