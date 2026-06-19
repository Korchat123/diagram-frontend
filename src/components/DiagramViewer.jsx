import { Braces, FolderTree, Network, Route, ServerCog } from 'lucide-react';
import { useMemo, useState } from 'react';
import { parseMdmap } from '../utils/mdmap.js';
import { createDiagramViews } from '../utils/diagramViews.js';
import ApiDiagram from './diagrams/ApiDiagram.jsx';
import ErDiagram from './diagrams/ErDiagram.jsx';
import FolderDiagram from './diagrams/FolderDiagram.jsx';
import FrontBackEnd from './diagrams/FrontBackEnd.jsx';
import SystemDiagram from './diagrams/SystemDiagram.jsx';

const tabs = [
  ['visual', 'Diagrams'],
  ['diagram', 'Diagram Text'],
  ['markdown', 'Markdown'],
];

const diagramComponents = {
  folder: { Component: FolderDiagram, Icon: FolderTree },
  system: { Component: SystemDiagram, Icon: ServerCog },
  'front-backend': { Component: FrontBackEnd, Icon: Network },
  'api-flow': { Component: ApiDiagram, Icon: Route },
  'data-model': { Component: ErDiagram, Icon: Braces },
};

function countBlocks(views) {
  return views.reduce((count, view) => count + view.matchCount, 0);
}

export default function DiagramViewer({ diagram, index }) {
  const [activeTab, setActiveTab] = useState('visual');
  const views = useMemo(
    () => createDiagramViews(diagram).filter((view) => !['system', 'api-flow'].includes(view.id)),
    [diagram]
  );
  const parsed = parseMdmap(diagram.content);
  const title = diagram.title || parsed.fileName || `Diagram ${index + 1}`;
  const files = diagram.files?.length ? diagram.files.join(', ') : parsed.fileName;
  const profile = views[0]?.profile || {};
  const totalMatches = countBlocks(views);

  return (
    <article className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <header className="grid gap-4 border-b border-slate-200 bg-white p-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">Generated diagram components</p>
          <h2 className="truncate text-xl font-semibold text-slate-950">{title}</h2>
          <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded bg-slate-100 px-2 py-1 text-slate-700 ring-1 ring-slate-200">{views.length} component diagrams</span>
            <span className="rounded bg-slate-100 px-2 py-1 text-slate-700 ring-1 ring-slate-200">{totalMatches} matched blocks</span>
            {profile.hasFrontend ? <span className="rounded bg-sky-50 px-2 py-1 text-sky-800 ring-1 ring-sky-200">frontend</span> : null}
            {profile.hasBackend ? <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-800 ring-1 ring-emerald-200">backend</span> : null}
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:justify-end">
          {files ? <span className="max-w-xl truncate rounded-md bg-white px-3 py-2 font-mono text-xs text-slate-600 ring-1 ring-slate-200">{files}</span> : null}
          {diagram.outputFolder ? <span className="max-w-xl truncate rounded-md bg-emerald-50 px-3 py-2 font-mono text-xs text-emerald-800 ring-1 ring-emerald-200">{diagram.outputFolder}</span> : null}
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1" role="tablist" aria-label="Diagram output views">
            {tabs.map(([id, label]) => (
              <button
                className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${activeTab === id ? 'bg-white text-blue-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-white/70'}`}
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="bg-slate-50 p-5">
        {activeTab === 'visual' ? (
          <section className="grid gap-5" aria-label="Generated component diagrams">
            {views.map((view) => {
              const config = diagramComponents[view.id];
              if (!config) return null;
              const { Component, Icon } = config;
              return (
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm" key={view.id}>
                  <div className="flex items-start gap-3 border-b border-slate-200 bg-white p-4">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-blue-700 text-white">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-950">{view.label}</h3>
                      <p className="text-sm leading-6 text-slate-600">{view.description}</p>
                    </div>
                  </div>
                  <div className="p-4">
                    <Component activeView={view} diagram={diagram} parsed={parsed} views={views} />
                  </div>
                </div>
              );
            })}
          </section>
        ) : (
          <pre className="max-h-[680px] overflow-auto rounded-lg bg-slate-950 p-4 text-sm leading-6 text-slate-100">
            {activeTab === 'diagram' ? diagram.diagramText : diagram.markdown || 'No Markdown was returned for this conversion.'}
          </pre>
        )}
      </div>
    </article>
  );
}
