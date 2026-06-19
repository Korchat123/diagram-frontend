import { LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

const stages = [
  'Connecting to the repository and checking its default branch.',
  'Reading folders and supported source files.',
  'Detecting frontend components and client API calls.',
  'Finding backend routes, middleware, and controllers.',
  'Finding database schemas and entity relationships.',
  'Building folder, frontend/backend, and ER diagrams.',
  'Preparing diagram text and Markdown output.',
];

const finalPhaseDetails = [
  'Combining repository paths, source facts, and detected relationships.',
  'Creating typed folder, frontend/backend, API, and data-model outputs.',
  'Rendering diagram nodes, connector data, and field metadata.',
  'Serializing mdmap, diagram text, Markdown, HTML, and CSS responses.',
  'Waiting for the server to finish processing the remaining source files.',
  'The request is still active. Large repositories can take several minutes.',
];

function formatElapsed(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function LoadingOverlay({ sourceCount = 1 }) {
  const [stageIndex, setStageIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    setStageIndex(0);
    setElapsedSeconds(0);
    const stageTimer = window.setInterval(() => {
      setStageIndex((current) => Math.min(current + 1, stages.length - 1));
    }, 1800);
    const elapsedTimer = window.setInterval(() => setElapsedSeconds((current) => current + 1), 1000);
    return () => {
      window.clearInterval(stageTimer);
      window.clearInterval(elapsedTimer);
    };
  }, [sourceCount]);

  const finalDetailIndex = Math.floor(Math.max(elapsedSeconds - 10, 0) / 3) % finalPhaseDetails.length;
  const currentDetail = stageIndex === stages.length - 1 ? finalPhaseDetails[finalDetailIndex] : '';

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-5 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loading-title"
      aria-describedby="loading-description"
    >
      <section className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start gap-4 border-b border-slate-200 p-6">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-blue-700 text-white">
            <LoaderCircle className="h-7 w-7 animate-spin" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">Repository analysis</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-950" id="loading-title">Generating project diagrams</h2>
            <p className="mt-1 text-sm text-slate-500">Analyzing {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}. Large repositories may take longer.</p>
          </div>
        </div>

        <div className="p-6">
          <div className="min-h-20" id="loading-description" aria-live="polite">
            <p className="text-sm font-semibold leading-6 text-slate-900">{stages[stageIndex]}</p>
            {currentDetail ? <p className="mt-1 text-sm leading-6 text-slate-600">{currentDetail}</p> : null}
          </div>
          <div className="mt-4 flex gap-1.5" aria-hidden="true">
            {stages.map((_, index) => (
              <span
                className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${index <= stageIndex ? 'bg-blue-600' : 'bg-slate-200'} ${index === stageIndex ? 'animate-pulse' : ''}`}
                key={index}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs leading-5 text-slate-500">
            <p>Keep this page open while the diagrams are generated.</p>
            <p className="font-mono font-semibold text-slate-700" aria-label={`Elapsed time ${formatElapsed(elapsedSeconds)}`}>Active {formatElapsed(elapsedSeconds)}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
