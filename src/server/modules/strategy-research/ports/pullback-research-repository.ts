import type {
  PullbackDecision,
  PullbackResearchState,
  PullbackSignal,
} from '../domain/pullback-research';

export interface PullbackResearchRepository {
  loadState(): PullbackResearchState | null;
  saveState(state: PullbackResearchState): void;
  listSignals(): PullbackSignal[];
  saveSignal(signal: PullbackSignal): void;
  listDecisions(): PullbackDecision[];
  saveDecision(decision: PullbackDecision): void;
}
