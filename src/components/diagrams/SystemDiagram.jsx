import SimpleFlowSvg from './SimpleFlowSvg.jsx';
import { allPaths, baseName, limitItems, repoArea, repoLabel, uniqueBy } from './diagramData.js';

export default function SystemDiagram({ activeView, diagram, parsed }) {
  const paths = allPaths(diagram, parsed);
  const folders = limitItems(uniqueBy(paths.map(repoArea), (folder) => folder), 5);
  const sourceDocs = limitItems(activeView.documents.map((document) => document.path), 4);
  const typed = limitItems((diagram.typedDiagrams || []).map((typedDiagram) => typedDiagram.title || typedDiagram.type || typedDiagram.id), 4);

  const lanes = [
    { id: 'repo', label: 'Repository', x: 40, color: '#2563eb', tint: '#eff6ff' },
    { id: 'areas', label: 'Project Areas', x: 300, color: '#059669', tint: '#ecfdf5' },
    { id: 'docs', label: 'Read Content', x: 560, color: '#7c3aed', tint: '#f5f3ff' },
    { id: 'diagrams', label: 'Generated Diagrams', x: 820, color: '#ca8a04', tint: '#fefce8' },
  ];
  const nodes = [
    { id: 'repo-root', lane: 'repo', row: 0, label: repoLabel(diagram), detail: `${paths.length} discovered paths` },
    ...folders.map((folder, index) => ({ id: `area-${index}`, lane: 'areas', row: index, label: folder, detail: 'top-level folder' })),
    ...sourceDocs.map((path, index) => ({ id: `doc-${index}`, lane: 'docs', row: index, label: baseName(path), detail: path })),
    ...(typed.length > 0 ? typed : ['diagram', 'mdmap', 'markdown']).map((name, index) => ({ id: `typed-${index}`, lane: 'diagrams', row: index, label: name, detail: 'generated from repo' })),
  ];
  const edges = folders.map((folder, index) => ['repo-root', `area-${index}`, 'contains'])
    .concat(sourceDocs.map((path, index) => [`area-${Math.max(0, folders.indexOf(repoArea(path)))}`, `doc-${index}`, 'reads']))
    .concat((typed.length > 0 ? typed : ['diagram', 'mdmap', 'markdown']).map((name, index) => [`doc-${Math.min(index, Math.max(0, sourceDocs.length - 1))}`, `typed-${index}`, 'renders']));

  return <SimpleFlowSvg title="system-diagram" lanes={lanes} nodes={nodes} edges={edges} height={Math.max(360, 130 + Math.max(folders.length, sourceDocs.length, typed.length) * 84)} />;
}
