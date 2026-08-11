import { useCallback, useEffect, useState } from 'react';

import { readAutomationPreference, writeAutomationPreference } from '../automation-preference';
import { tradingApi } from '../api/trading-api';
import type { Candle, CandleInterval, MarketQuote, TradingConfiguration, TradingSnapshot } from '../types';

export function useTradingWorkspace() {
  const [snapshot, setSnapshot] = useState<TradingSnapshot | null>(null);
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
  const [interval, setChartInterval] = useState<CandleInterval>('1m');
  const [isLoading, setIsLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoUniverse = snapshot?.configuration.autoUniverse ?? true;
  const watchlistKey = snapshot?.configuration.watchlist.join(',') ?? '';
  const lookbackMinutes = snapshot?.configuration.lookbackMinutes ?? 2;

  const loadSession = useCallback(async (quiet = false) => {
    try {
      if (!quiet) setIsLoading(true);
      setSnapshot(await tradingApi.session());
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      if (!quiet) setIsLoading(false);
    }
  }, []);

  const loadWatch = useCallback(async () => {
    try {
      const symbols = autoUniverse ? null : watchlistKey.split(',').filter(Boolean);
      const result = await tradingApi.watch(symbols, lookbackMinutes);
      setQuotes(result.quotes);
      if (result.quotes.length && !result.quotes.some((item) => item.symbol === selectedSymbol)) {
        setSelectedSymbol(result.quotes[0].symbol);
      }
    } catch (cause) {
      setError(messageOf(cause));
    }
  }, [autoUniverse, lookbackMinutes, selectedSymbol, watchlistKey]);

  const loadCandles = useCallback(async () => {
    try {
      const result = await tradingApi.candles(selectedSymbol, interval);
      setCandles(result.candles);
    } catch (cause) {
      setCandles([]);
      setError(messageOf(cause));
    }
  }, [interval, selectedSymbol]);

  useEffect(() => {
    let cancelled = false;
    const initializeSession = async () => {
      try {
        setIsLoading(true);
        const current = await tradingApi.session();
        const preference = readAutomationPreference();
        let restored = current;
        let restorationFailed = false;

        if (current.status === 'running') {
          writeAutomationPreference(true);
        } else if (
          current.status === 'paused'
          && current.executionMode !== 'mainnet-readonly'
          && preference?.enabled
        ) {
          try {
            restored = await tradingApi.control('start');
            writeAutomationPreference(restored.status === 'running');
          } catch (cause) {
            restorationFailed = true;
            writeAutomationPreference(false);
            if (!cancelled) setError(messageOf(cause));
          }
        }

        if (!cancelled) {
          setSnapshot(restored);
          if (!restorationFailed) setError(null);
        }
      } catch (cause) {
        if (!cancelled) setError(messageOf(cause));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void initializeSession();
    const timer = window.setInterval(() => void loadSession(true), 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadSession]);

  useEffect(() => {
    void loadWatch();
    const timer = window.setInterval(() => void loadWatch(), 20_000);
    return () => window.clearInterval(timer);
  }, [loadWatch]);

  useEffect(() => {
    void loadCandles();
    const timer = window.setInterval(() => void loadCandles(), 15_000);
    return () => window.clearInterval(timer);
  }, [loadCandles]);

  const control = async (action: 'start' | 'pause') => {
    try {
      setPending(true);
      const next = await tradingApi.control(action);
      setSnapshot(next);
      writeAutomationPreference(next.status === 'running');
      await loadWatch();
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setPending(false);
    }
  };

  const configure = async (configuration: Partial<TradingConfiguration>) => {
    try {
      setPending(true);
      setSnapshot(await tradingApi.configure(configuration));
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setPending(false);
    }
  };

  return {
    snapshot,
    quotes,
    candles,
    selectedSymbol,
    interval,
    isLoading,
    pending,
    error,
    setSelectedSymbol,
    setChartInterval,
    control,
    configure,
    retry: () => Promise.all([loadSession(), loadWatch(), loadCandles()]),
    dismissError: () => setError(null),
  };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Unexpected error.');
