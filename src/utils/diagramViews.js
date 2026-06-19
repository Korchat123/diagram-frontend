import { parseMdmap } from './mdmap.js';

export const diagramViewTypes = [
  {
    id: 'folder',
    label: 'Folder Diagram',
    description: 'Repository folders and important files.',
    terms: ['folder', 'folders', 'tree', 'file ', 'src/', 'webapp/', 'frontend/', 'backend/', 'convert/', 'structure'],
  },
  {
    id: 'system',
    label: 'System Diagram',
    description: 'Main project areas and their responsibilities.',
    terms: ['architecture', 'module', 'service', 'component', 'renderer', 'parser', 'scanner', 'writer', 'frontend', 'backend', 'convert'],
  },
  {
    id: 'front-backend',
    label: 'Frontend Backend Diagram',
    description: 'UI, API boundary, backend services, and response loop.',
    terms: ['frontend', 'backend', 'client', 'server', 'api', 'request', 'response', 'route', 'component'],
  },
  {
    id: 'api-flow',
    label: 'API Diagram',
    description: 'Request routes, controllers, services, and conversion output.',
    terms: ['api', 'route', 'request', 'response', 'post ', 'get ', '/api/', 'github', 'from-folder', 'from-diagram', '->'],
  },
  {
    id: 'data-model',
    label: 'ER Diagram',
    description: 'Persisted metadata and response entities.',
    terms: ['model', 'schema', 'entity', 'field', 'json', 'mongodb', 'mongoose', 'metadata', 'diagramrun', 'conversion'],
  },
];

function blockText(block) {
  return [block.kind, block.text, block.body].filter(Boolean).join(' ');
}

function documentText(document) {
  return [document.path, ...document.blocks.map(blockText)].join('\n').toLowerCase();
}

function matchesView(document, view) {
  const text = documentText(document);
  return view.terms.some((term) => text.includes(term.toLowerCase()));
}

function fallbackDocuments(parsed) {
  if (parsed.documents.length > 0) {
    return parsed.documents;
  }

  return [{
    id: 'document-empty',
    path: parsed.fileName || '(conversion)',
    blocks: parsed.sections.flatMap((section) => [
      { kind: 'heading', level: Number(section.kind?.[1]) || 2, text: section.title, body: section.body },
      ...section.items.map((item) => ({ kind: 'list', text: item.text })),
    ]),
  }];
}

function typedDocuments(diagram) {
  if (!Array.isArray(diagram.typedDiagrams)) return new Map();
  const byView = new Map([
    ['folder-structure', 'folder'],
    ['architecture', 'system'],
    ['front-backend', 'front-backend'],
    ['api-flow', 'api-flow'],
    ['data-model', 'data-model'],
  ]);
  const typed = new Map();

  for (const typedDiagram of diagram.typedDiagrams) {
    const viewId = byView.get(typedDiagram.type) || byView.get(typedDiagram.id);
    if (!viewId) continue;
    const parsed = parseMdmap(typedDiagram.mdmap || typedDiagram.content || '');
    typed.set(viewId, fallbackDocuments(parsed).map((document) => ({
      ...document,
      typedTitle: typedDiagram.title,
      typedId: typedDiagram.id,
      files: typedDiagram.files || [],
    })));
  }

  return typed;
}

function detectRepositoryProfile(diagram, documents) {
  const paths = [
    ...(Array.isArray(diagram.entries) ? diagram.entries.map((entry) => entry.path) : []),
    ...(Array.isArray(diagram.files) ? diagram.files : []),
    ...documents.map((document) => document.path),
  ].filter(Boolean).map((path) => String(path).toLowerCase());
  const repositoryRoles = Array.isArray(diagram.repositories)
    ? diagram.repositories.map((repository) => String(repository.role || '').toLowerCase())
    : [];

  const text = [
    diagram.content,
    diagram.mdmap,
    diagram.diagramText,
    diagram.markdown,
    ...documents.flatMap((document) => document.blocks.map(blockText)),
  ].filter(Boolean).join('\n').toLowerCase();

  const hasBackend = repositoryRoles.some((role) => role === 'backend' || role === 'fullstack') || paths.some((path) => (
    /(^|[/\\])[^/\\]*backend[^/\\]*([/\\]|$)/.test(path)
    || /(^|[/\\])[^/\\]*server[^/\\]*([/\\]|$)/.test(path)
    || /(^|[/\\])(backend|server|api|routes?|controllers?|models?|schemas?|middleware)([/\\]|$)/.test(path)
    || /\.(controller|route|model|schema|service)\.[jt]sx?$/.test(path)
    || path.includes('/api/')
  )) || /\b(express|fastify|koa|nestjs|mongoose|prisma|sequelize|controller|middleware|schema)\b/.test(text);

  const hasFrontend = repositoryRoles.some((role) => role === 'frontend' || role === 'fullstack') || paths.some((path) => (
    /(^|[/\\])[^/\\]*(frontend|front-end)[^/\\]*([/\\]|$)/.test(path)
    || /(^|[/\\])(frontend|client|web|ui|pages|components)([/\\]|$)/.test(path)
    || /\.(jsx|tsx|vue|svelte)$/.test(path)
  )) || /\b(react|vite|next\.js|component|jsx|tsx|tailwind|browser|dom)\b/.test(text);

  return { hasBackend, hasFrontend, repositories: diagram.repositories || [] };
}

export function createDiagramViews(diagram) {
  const parsed = parseMdmap(diagram.mdmap || diagram.content || '');
  const documents = fallbackDocuments(parsed);
  const profile = detectRepositoryProfile(diagram, documents);
  const typed = typedDocuments(diagram);

  return diagramViewTypes.map((view) => {
    const matchedDocuments = typed.get(view.id) || documents.filter((document) => matchesView(document, view));
    return {
      ...view,
      profile,
      documents: matchedDocuments.length > 0 ? matchedDocuments : documents.slice(0, 2),
      matchCount: matchedDocuments.reduce((count, document) => count + Math.max(document.blocks.length, 1), 0),
    };
  });
}
