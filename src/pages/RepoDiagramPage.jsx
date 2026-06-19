import { useMemo, useState } from 'react';
import DiagramViewer from '../components/DiagramViewer.jsx';
import EmptyState from '../components/EmptyState.jsx';
import LoadingOverlay from '../components/LoadingOverlay.jsx';
import RepoUrlForm from '../components/RepoUrlForm.jsx';
import StatusMessage from '../components/StatusMessage.jsx';
import { requestRepoDiagrams } from '../services/diagramService.js';

export default function RepoDiagramPage() {
  const [diagrams, setDiagrams] = useState([]);
  const [repoUrls, setRepoUrls] = useState([]);
  const [status, setStatus] = useState({ type: 'idle', message: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingSourceCount, setLoadingSourceCount] = useState(1);
  const [missingPart, setMissingPart] = useState(null); // 'frontend' or 'backend'

  const hasDiagrams = diagrams.length > 0;
  const pageTitle = useMemo(() => {
    if (repoUrls.length === 0) {
      return 'Repository Diagrams';
    }

    try {
      return repoUrls.map(url => {
        try {
          return new URL(url).pathname.replace(/^\/|\/$/g, '');
        } catch {
          return url;
        }
      }).join(' + ') || 'Repository Diagrams';
    } catch {
      return 'Repository Diagrams';
    }
  }, [repoUrls]);

  function detectMissingParts(entries, repositories = []) {
    const roles = repositories.map((repository) => String(repository.role || '').toLowerCase());
    if (roles.length > 0) {
      const hasBackendRole = roles.some((role) => role === 'backend' || role === 'fullstack');
      const hasFrontendRole = roles.some((role) => role === 'frontend' || role === 'fullstack');
      if (hasBackendRole && !hasFrontendRole) return 'frontend';
      if (hasFrontendRole && !hasBackendRole) return 'backend';
      return null;
    }

    const paths = entries.map(e => String(e.path || e).toLowerCase());
    const hasBackend = paths.some(p => (
      /(^|[/\\])(backend|server|api|routes?|controllers?|models?|schemas?|middleware)([/\\]|$)/.test(p)
      || /\.(controller|route|model|schema|service)\.[jt]sx?$/.test(p)
    ));
    const hasFrontend = paths.some(p => (
      /(^|[/\\])(frontend|client|ui|web|pages|components)([/\\]|$)/.test(p)
      || /\.(jsx|tsx|vue|svelte)$/.test(p)
    ));
    
    // If it has neither explicitly named folders, check for common patterns
    if (!hasBackend && !hasFrontend) {
      const hasPackageJson = paths.some(p => p.endsWith('package.json'));
      const hasSrc = paths.some(p => p.includes('src/'));
      if (hasPackageJson && hasSrc) return null;
    }

    if (hasBackend && !hasFrontend) return 'frontend';
    if (hasFrontend && !hasBackend) return 'backend';
    return null;
  }

  async function handleSubmit(nextRepoUrl, secondaryUrl = null) {
    const urls = [nextRepoUrl, secondaryUrl].filter(Boolean);
    setLoadingSourceCount(Math.max(urls.length, 1));
    setIsSubmitting(true);
    setStatus({ type: 'loading', message: 'Generating diagrams and Markdown.' });

    try {
      const result = await requestRepoDiagrams(urls.length > 1 ? urls : urls[0]);
      setDiagrams(result.diagrams);
      setRepoUrls(urls);
      
      const missing = detectMissingParts([...(result.entries || []), ...(result.files || [])], result.repositories || []);
      setMissingPart(urls.length < 2 ? missing : null);

      setStatus({
        type: 'success',
        message: result.outputFolder
          ? `Loaded ${result.diagrams.length} diagram${result.diagrams.length === 1 ? '' : 's'} and wrote files to ${result.outputFolder}.`
          : `Loaded ${result.diagrams.length} diagram${result.diagrams.length === 1 ? '' : 's'}.`,
      });
    } catch (error) {
      setStatus({
        type: 'error',
        message: error.message || 'Unable to generate diagrams or Markdown.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100">
      {isSubmitting ? <LoadingOverlay sourceCount={loadingSourceCount} /> : null}
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 pb-8 pt-20">
      <section className="grid items-end gap-5 border-b border-slate-300 pb-6 lg:grid-cols-[minmax(240px,1fr)_minmax(400px,680px)]" aria-labelledby="page-title">
        <div className="min-w-0">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">Repository diagram workspace</p>
          <h1 className="truncate text-3xl font-semibold tracking-normal text-slate-950" id="page-title">{pageTitle}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Generate folder, frontend/backend, and ER diagrams from one repo or a frontend/backend pair.
          </p>
        </div>
        <RepoUrlForm isSubmitting={isSubmitting} onSubmit={handleSubmit} missingPart={missingPart} primaryUrl={repoUrls[0]} />
      </section>

      <StatusMessage status={status} />

      <section className="grid gap-5" aria-label="Generated diagrams">
        {hasDiagrams ? (
          diagrams.map((diagram, index) => (
            <DiagramViewer
              key={`${diagram.title}-${index}`}
              diagram={diagram}
              index={index}
            />
          ))
        ) : (
          <EmptyState />
        )}
      </section>
      </div>
    </main>
  );
}
