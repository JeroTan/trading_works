import type { SchedulerPort } from '../ports/scheduler';

export class NodeScheduler implements SchedulerPort {
  every(intervalMs: number, task: () => Promise<void>) {
    const timer = setInterval(() => void task(), intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }

  once(delayMs: number, task: () => Promise<void>) {
    const timer = setTimeout(() => void task(), delayMs);
    timer.unref();
  }
}
