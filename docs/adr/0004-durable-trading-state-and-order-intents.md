---
status: accepted
---

# Persist Trading Sessions and Order Intents in local SQLite

Trading Works stores each Execution Mode's Trading Session and Binance Order Intents in local SQLite because a live exchange fill can outlive the Node process that submitted it. Order Intent is persisted before exchange POST, confirmed fill is committed to Trading Session state before acknowledgement removes the intent, and boot reconciliation runs before new entries; this adds local database coupling but prevents JSON crash windows and duplicate retries.
