import type { ManualTradeProposal, PrepareManualTrade } from '../domain/manual-trade-proposal';
import type { ManualTradeExecutionPort } from '../ports/manual-trade-execution';

interface Options {
  now?: () => Date;
  createId?: () => string;
  ttlMs?: number;
  execute?: ManualTradeExecutionPort['execute'];
}

export interface ManualTradeProposalBook {
  prepare(input: PrepareManualTrade): ManualTradeProposal;
  get(id: string): ManualTradeProposal | null;
  confirm(id: string): Promise<ManualTradeProposal>;
  cancel(id: string): ManualTradeProposal;
}

export function createManualTradeProposalBook({
  now = () => new Date(),
  createId = () => crypto.randomUUID(),
  ttlMs = 120_000,
  execute = async () => {
    throw new Error('Manual trade execution is unavailable.');
  },
}: Options = {}): ManualTradeProposalBook {
  const proposals = new Map<string, ManualTradeProposal>();
  return {
    prepare(input) {
      const fromAsset = asset(input.fromAsset);
      const toAsset = asset(input.toAsset);
      if (fromAsset === toAsset) throw new Error('Choose two different coins.');
      const created = now();
      const proposal: ManualTradeProposal = {
        id: createId(),
        status: 'needs-confirmation',
        action: fromAsset === 'USDT' ? 'buy' : toAsset === 'USDT' ? 'sell' : 'convert',
        fromAsset,
        toAsset,
        amount: amount(input.amount),
        createdAt: created.toISOString(),
        expiresAt: new Date(created.getTime() + ttlMs).toISOString(),
      };
      proposals.set(proposal.id, proposal);
      return clone(proposal);
    },
    get(id) {
      const proposal = proposals.get(id);
      return proposal ? clone(proposal) : null;
    },
    async confirm(id) {
      const proposal = requireOpen(id, proposals, now);
      proposals.set(id, { ...proposal, status: 'executing' });
      try {
        const execution = await execute(clone(proposal));
        const filled: ManualTradeProposal = { ...proposal, status: 'filled', execution };
        proposals.set(id, filled);
        return clone(filled);
      } catch (error) {
        const failed: ManualTradeProposal = {
          ...proposal,
          status: 'failed',
          failure: error instanceof Error ? error.message : 'Manual trade failed.',
        };
        proposals.set(id, failed);
        return clone(failed);
      }
    },
    cancel(id) {
      return update(id, 'cancelled', proposals, now);
    },
  };
}

function update(
  id: string,
  status: 'cancelled',
  proposals: Map<string, ManualTradeProposal>,
  now: () => Date,
) {
  const proposal = requireOpen(id, proposals, now);
  const updated = { ...proposal, status };
  proposals.set(id, updated);
  return clone(updated);
}

function requireOpen(
  id: string,
  proposals: Map<string, ManualTradeProposal>,
  now: () => Date,
) {
  const proposal = proposals.get(id);
  if (!proposal) throw new Error('Trade proposal was not found.');
  if (proposal.status !== 'needs-confirmation') throw new Error(`Trade proposal is already ${proposal.status}.`);
  if (Date.parse(proposal.expiresAt) <= now().getTime()) throw new Error('Trade proposal expired. Ask AI to prepare a new one.');
  return proposal;
}

function asset(value: string) {
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,10}$/.test(normalized)) throw new Error('Coin must use a 2–10 character Binance asset code.');
  return normalized;
}

function amount(value: string | number) {
  if (typeof value === 'string' && /^(all|all[ -]?in|everything|100%)$/i.test(value.trim())) return { kind: 'all' as const };
  const parsed = typeof value === 'number' ? value : Number(value.trim());
  if (!(parsed > 0) || !Number.isFinite(parsed)) throw new Error('Amount must be a positive number or “all”.');
  return { kind: 'exact' as const, value: parsed };
}

const clone = (proposal: ManualTradeProposal): ManualTradeProposal => structuredClone(proposal);
