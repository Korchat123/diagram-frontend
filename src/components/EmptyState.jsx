export default function EmptyState() {
  return (
    <div className="grid min-h-[420px] place-items-center rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
      <div className="grid w-full max-w-sm gap-4">
        <div className="mx-auto grid w-48 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-hidden="true">
          <span className="h-4 rounded bg-blue-200" />
          <span className="h-4 rounded bg-emerald-200" />
          <span className="h-4 rounded bg-slate-300" />
        </div>
        <h2 className="text-xl font-semibold text-slate-950">No diagrams loaded</h2>
        <p className="text-sm leading-6 text-slate-600">Submit a GitHub repository URL, local folder, or pasted diagram to render diagrams and AI-readable Markdown here.</p>
      </div>
    </div>
  );
}
