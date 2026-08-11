import type { ManualTradeProposal, PrepareManualTrade } from '../domain/manual-trade-proposal';

interface Options {
  now?: () => Date;
  createId?: () => string;
  ttlMs?: number;
}

export interface ManualTradeProposalBook {
  prepare(input: PrepareManualTrade): ManualTradeProposal;
  get(id: string): ManualTradeProposal | null;
  confirm(id: string): ManualTradeProposal;
  cancel(id: string): ManualTradeProposal;
}

export function createManualTradeProposalBook({
  now = () => new Date(),
  createId = () => crypto.randomUUID(),
  ttlMs = 120_000,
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
    confirm(id) {
      return update(id, 'confirmed', proposals, now);
    },
    cancel(id) {
      return update(id, 'cancelled', proposals, now);
    },
  };
}

function update(
  id: string,
  status: 'confirmed' | 'cancelled',
  proposals: Map<string, ManualTradeProposal>,
  now: () => Date,
) {
  const proposal = proposals.get(id);
  if (!proposal) throw new Error('Trade proposal was not found.');
  if (proposal.status !== 'needs-confirmation') throw new Error(`Trade proposal is already ${proposal.status}.`);
  if (Date.parse(proposal.expiresAt) <= now().getTime()) throw new Error('Trade proposal expired. Ask AI to prepare a new one.');
  const updated = { ...proposal, status };
  proposals.set(id, updated);
  return clone(updated);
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
