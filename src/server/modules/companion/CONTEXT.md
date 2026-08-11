# Companion

Language for a read-only assistant that explains current automation without controlling trades or money.

## Language

**Companion**:
An explainer that answers questions about Trading Session state, market observations, risk, and payout setup, and may prepare a Manual Trade Proposal for Operator confirmation.
_Avoid_: Trader agent, trading bot, execution agent

**Companion Question**:
An Operator's request for a plain-language explanation using available context and inspections.
_Avoid_: AgenticInstruction, prompt, command

**Companion Answer**:
A plain-language response that separates observed facts from uncertainty and does not recommend a trade.
_Avoid_: Signal, advice, instruction

**Companion Review**:
A scheduled check for one important change, risk, or reason no trade occurred while a Trading Session runs.
_Avoid_: Autonomous decision, scheduled trade

**Companion Inspection**:
A read-only capability for observing Trading Session state, market movement, or canonical risk definitions.
_Avoid_: AgentTools, action tool, trading tool

**Proposal Tool**:
A capability that converts a clear Operator request into a structured Manual Trade Proposal. It cannot confirm a proposal or place an Order.
_Avoid_: Buy tool, execution tool, autonomous trade

**Insight**:
A plain-language observation about current market data, risk, or Trading Session activity.
_Avoid_: Advice, signal
