# Strategy Research

Language for observation-only strategy experiments that cannot place Orders or change Automated Trading state.

## Language

**Strategy Test**:
A versioned, observation-only market rule that records what might have happened without buying or selling.
_Avoid_: Live strategy, shadow trader, autonomous trader

**Possible Test Buy**:
A completed-candle event that passes one Strategy Test's entry rules and starts a hypothetical result.
_Avoid_: Order, recommendation, guaranteed signal

**Test Result**:
A hypothetical entry and exit with estimated trading costs, best point, worst point, and forward returns.
_Avoid_: Position, realized profit, account return

**Market Direction**:
The one-hour classification used to allow a price-dip test only when price is mostly rising or moving sideways.
_Avoid_: Prediction, AI forecast, guaranteed trend

**Basic Check**:
The price-dip test that requires a fast dip followed by a completed-candle recovery.
_Avoid_: Core variant, default signal

**Extra Activity Check**:
The Basic Check plus above-median trading activity on the recovery candle.
_Avoid_: Volume confirmation, advanced signal

**Human Review Gate**:
Evidence requirements that permit review of a Strategy Test. Passing never enables real-money execution.
_Avoid_: Promotion, approval, safe-to-trade flag
