export default function StatusMessage({ status }) {
  if (!status.message) {
    return null;
  }

  const toneClassName = {
    loading: 'border-blue-200 bg-blue-50 text-blue-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    error: 'border-red-200 bg-red-50 text-red-800',
    idle: 'border-slate-200 bg-white text-slate-700'
  }[status.type] ?? 'border-slate-200 bg-white text-slate-700';

  return (
    <div className={`rounded-lg border px-4 py-3 text-sm font-medium ${toneClassName}`} role="status">
      {status.message}
    </div>
  );
}
