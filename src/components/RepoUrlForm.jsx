import { useState } from 'react';

export default function RepoUrlForm({ isSubmitting, onSubmit, missingPart, primaryUrl }) {
  const [repoUrl, setRepoUrl] = useState('');
  const [secondaryUrl, setSecondaryUrl] = useState('');
  const [validationMessage, setValidationMessage] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedUrl = repoUrl.trim();
    const trimmedSecondaryUrl = secondaryUrl.trim();

    if (!trimmedUrl && !primaryUrl) {
      setValidationMessage('Enter a GitHub repository URL, local folder, Markdown, or diagram text.');
      return;
    }

    setValidationMessage('');
    onSubmit(trimmedUrl || primaryUrl, trimmedSecondaryUrl || null);
  }

  return (
    <form className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" onSubmit={handleSubmit}>
      <div className="grid gap-2">
        <label className="text-sm font-semibold text-slate-800" htmlFor="repo-url">
          {primaryUrl ? 'Primary repository' : 'Primary repository or content'}
        </label>
        <div className="grid gap-2 rounded-md border border-slate-300 bg-white p-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100">
          <textarea
            className="min-h-20 min-w-0 resize-y rounded border-0 px-2 py-2 font-mono text-sm text-slate-950 outline-none placeholder:text-slate-400 disabled:bg-slate-50"
            id="repo-url"
            name="repo-url"
            placeholder={"https://github.com/user/frontend-repo\n\nor C:\\projects\\app\n\nor paste Markdown / diagram text"}
            value={primaryUrl && !repoUrl ? primaryUrl : repoUrl}
            disabled={isSubmitting}
            onChange={(event) => setRepoUrl(event.target.value)}
            aria-describedby={validationMessage ? 'repo-url-error' : undefined}
          />
        </div>
      </div>

      <div className="grid gap-2">
        <label className="text-sm font-semibold text-slate-800" htmlFor="secondary-url">
          {missingPart ? `Add ${missingPart} repository` : 'Backend repository for pair diagrams'}
        </label>
        <div className="grid gap-2 rounded-md border border-slate-300 bg-white p-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100">
          <input
            className="rounded border-0 px-2 py-2 font-mono text-sm text-slate-950 outline-none placeholder:text-slate-400 disabled:bg-slate-50"
            type="text"
            id="secondary-url"
            name="secondary-url"
            placeholder={`https://github.com/user/${missingPart || 'backend-repo'}`}
            value={secondaryUrl}
            disabled={isSubmitting}
            onChange={(event) => setSecondaryUrl(event.target.value)}
          />
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Leave this blank for a single repository. Add a second GitHub repo to enable frontend/backend interaction diagrams.
        </p>
        {missingPart ? (
          <p className="text-xs font-medium text-blue-700">
            Current files look like {missingPart === 'backend' ? 'frontend' : 'backend'} only. Add the {missingPart} repository to enable cross-system diagrams.
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-xs font-medium text-slate-500">GitHub pairs are merged into one namespaced diagram set.</span>
        <button
          className="ml-auto rounded-md bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-55"
          type="submit"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Generating...' : (secondaryUrl.trim() ? 'Generate combined' : 'Generate')}
        </button>
      </div>

      {validationMessage ? (
        <p className="text-sm font-medium text-red-700" id="repo-url-error">
          {validationMessage}
        </p>
      ) : null}
    </form>
  );
}
