import type { CompanionMessage } from '../domain/companion';

export interface CompanionAgentPort {
  answer(message: string, history: CompanionMessage[]): Promise<string>;
}
