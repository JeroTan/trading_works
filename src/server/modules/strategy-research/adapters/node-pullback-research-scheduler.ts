import type { PullbackResearchSchedulerPort } from '../ports/pullback-research-scheduler';

export class NodePullbackResearchScheduler implements PullbackResearchSchedulerPort {
  every(milliseconds: number, task: () => void | Promise<void>) {
    const handle = setInterval(() => void task(), milliseconds);
    return () => clearInterval(handle);
  }
}
