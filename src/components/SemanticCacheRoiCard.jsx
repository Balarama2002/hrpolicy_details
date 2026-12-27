import React, { useMemo } from 'react';
import { Zap, DollarSign, ShieldCheck, ThumbsUp, Sparkles } from 'lucide-react';

function calcHelpfulPct(items) {
  let helpful = 0;
  let notHelpful = 0;
  for (const item of items) {
    if (item.feedback === 'helpful') helpful += 1;
    else if (item.feedback === 'not_helpful') notHelpful += 1;
  }
  const rated = helpful + notHelpful;
  return {
    rated,
    helpful,
    pct: rated > 0 ? Math.round((helpful / rated) * 100) : null,
  };
}

export default function SemanticCacheRoiCard({ logs = [] }) {
  const metrics = useMemo(() => {
    const total = logs.length;
    const cached = logs.filter((l) => l.cacheHit === true);
    const live = logs.filter((l) => l.cacheHit !== true);

    const invocationsAvoided = cached.length;
    const hitRatePct = total > 0 ? ((invocationsAvoided / total) * 100).toFixed(1) : '0.0';

    const liveWithTokens = live.filter((l) => Number(l.totalTokens || 0) > 0);
    const avgLiveTokens =
      liveWithTokens.length > 0
        ? liveWithTokens.reduce((sum, l) => sum + Number(l.totalTokens || 0), 0) / liveWithTokens.length
        : 0;

    const liveWithCost = live.filter((l) => Number(l.estimatedCostUsd || 0) > 0);
    const avgLiveCostUsd =
      liveWithCost.length > 0
        ? liveWithCost.reduce((sum, l) => sum + Number(l.estimatedCostUsd || 0), 0) / liveWithCost.length
        : 0;

    const tokensSaved = Math.round(invocationsAvoided * avgLiveTokens);
    const costSavedUsd = invocationsAvoided * avgLiveCostUsd;

    const scored = cached.filter((l) => typeof l.similarityScore === 'number' && !Number.isNaN(l.similarityScore));
    const avgSimilarity =
      scored.length > 0
        ? (scored.reduce((sum, l) => sum + l.similarityScore, 0) / scored.length).toFixed(3)
        : null;

    const cachedQuality = calcHelpfulPct(cached);
    const liveQuality = calcHelpfulPct(live);

    return {
      total,
      invocationsAvoided,
      hitRatePct,
      tokensSaved,
      costSavedUsd,
      avgSimilarity,
      cachedQuality,
      liveQuality,
    };
  }, [logs]);

  return (
    <section className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Semantic Cache ROI &amp; Accuracy Proof
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified LLM invocations avoided, spend reduced, and response quality parity (Admin &amp; HR only)
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
          Similarity Gate ≥ 0.92 • Personal Queries Bypassed
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Invocations Avoided */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            <span>LLM Invocations Avoided</span>
            <Zap className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.invocationsAvoided.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {metrics.hitRatePct}% cache hit rate across {metrics.total.toLocaleString()} queries
          </div>
        </div>

        {/* 2. Expenditure Reduced */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Estimated Spend Saved</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            ${metrics.costSavedUsd.toFixed(4)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            ~{metrics.tokensSaved.toLocaleString()} LLM tokens avoided
          </div>
        </div>

        {/* 3. Semantic Match Precision */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Avg Cache Similarity</span>
            <ShieldCheck className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.avgSimilarity !== null ? metrics.avgSimilarity : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Minimum threshold enforced: 0.920
          </div>
        </div>

        {/* 4. Accuracy / Quality Parity */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Helpful Rate (Cached vs Live)</span>
            <ThumbsUp className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.cachedQuality.pct !== null ? `${metrics.cachedQuality.pct}%` : '—'}
            <span className="text-sm font-semibold text-slate-400 mx-1.5">vs</span>
            {metrics.liveQuality.pct !== null ? `${metrics.liveQuality.pct}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Rated: {metrics.cachedQuality.rated} cached • {metrics.liveQuality.rated} live LLM
          </div>
        </div>
      </div>
    </section>
  );
}
