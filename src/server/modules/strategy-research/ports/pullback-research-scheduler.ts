export interface PullbackResearchSchedulerPort {
  every(milliseconds: number, task: () => void | Promise<void>): () => void;
}
