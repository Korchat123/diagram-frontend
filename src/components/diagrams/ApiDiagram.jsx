import SimpleFlowSvg from './SimpleFlowSvg.jsx';
import { allPaths, baseName, pathDetail, pickPaths, typedDiagramContent, uniqueBy } from './diagramData.js';

const sourceFilePattern = /\.(cjs|mjs|js|jsx|ts|tsx)$/i;
const markdownPattern = /\.md$/i;
const clientCallPattern = /\bclient\s+(GET|POST|PUT|PATCH|DELETE|REQUEST)\s+([^\s]+)|\b(fetch|axios\.(get|post|put|patch|delete))\s*\(\s*['"`]([^'"`]+)['"`]/i;
const endpointPattern = /\bendpoint\s+(GET|POST|PUT|PATCH|DELETE|USE)\s+([^\s]+)/i;
const dataPattern = /(^|\/)(models?|schemas?|db|database|repositories?)(\/|$)|\.(model|schema)\.[cm]?[jt]s$/i;

function isSourcePath(path) {
  return sourceFilePattern.test(path) && !markdownPattern.test(path);
}

function sourcePaths(paths) {
  return uniqueBy(paths.filter(isSourcePath), (path) => path);
}

function linesFromApiContent(diagram) {
  return typedDiagramContent(diagram, 'api-flow')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)]|list|p|h[1-6])\s+/i, '').trim())
    .filter((line) => line && !markdownPattern.test(line.split(':')[0] || ''));
}

function endpointLabel(line) {
  const endpoint = line.match(endpointPattern);
  if (endpoint) return `${endpoint[1].toUpperCase()} ${endpoint[2]}`;
  const client = line.match(clientCallPattern);
  if (client) {
    const method = client[1] || client[4] || 'REQUEST';
    const route = client[2] || client[5];
    return `${method.toUpperCase()} ${route}`;
  }
  return '';
}

function nodesFromLines(lines, lane, pattern, count = 5) {
  return uniqueBy(lines.filter((line) => pattern.test(line)), (line) => line)
    .slice(0, count)
    .map((line, index) => {
      const [path, detail = 'source inference'] = line.split(/:\s+/, 2);
      return {
        id: `${lane}-line-${index}`,
        lane,
        row: index,
        label: endpointLabel(line) || baseName(path),
        detail: detail.replace(/\s+for HTTP response$/i, ''),
        path,
      };
    });
}

function pathNodes(paths, lane, count = 5) {
  return paths.slice(0, count).map((path, index) => ({
    id: `${lane}-path-${index}`,
    lane,
    row: index,
    label: baseName(path),
    detail: pathDetail(path),
    path,
  }));
}

export default function ApiDiagram({ activeView, diagram, parsed }) {
  const paths = sourcePaths(allPaths(diagram, parsed));
  const lines = linesFromApiContent(diagram);
  const clientNodes = nodesFromLines(lines, 'client', clientCallPattern, 5);
  const routePaths = pickPaths(paths, [/(^|\/)(api|routes?|endpoints?)(\/|$)/i, /route\.[cm]?[jt]sx?$/i, /routes?\.[cm]?[jt]sx?$/i], 5);
  const controllerPaths = pickPaths(paths, [/(^|\/)controllers?(\/|$)/i, /\.controller\.[cm]?[jt]sx?$/i], 5);
  const servicePaths = pickPaths(paths, [/(^|\/)services?(\/|$)/i, /\.service\.[cm]?[jt]sx?$/i], 5);
  const dataPaths = pickPaths(paths, [dataPattern], 5);
  const endpointNodes = nodesFromLines(lines, 'route', endpointPattern, 5);
  const routeNodes = endpointNodes.length ? endpointNodes : pathNodes(routePaths, 'route');
  const handlerNodes = pathNodes([...controllerPaths, ...servicePaths], 'handler');
  const dataNodes = pathNodes(dataPaths, 'data');
  const apiNodes = routeNodes.length ? routeNodes : pathNodes(paths, 'route', 3);
  const backendNodes = handlerNodes.length ? handlerNodes : pathNodes(paths.filter((path) => !routePaths.includes(path)), 'handler', 3);
  const lanes = [
    { id: 'client', label: 'Client Calls', x: 50, color: '#0284c7', tint: '#f0f9ff' },
    { id: 'route', label: 'API Routes', x: 310, color: '#7c3aed', tint: '#f5f3ff' },
    { id: 'handler', label: 'Handlers', x: 570, color: '#059669', tint: '#ecfdf5' },
    { id: 'data', label: 'Data / External', x: 830, color: '#ca8a04', tint: '#fefce8' },
  ];
  const nodes = [...clientNodes, ...apiNodes, ...backendNodes, ...dataNodes];
  const rowCount = Math.max(clientNodes.length, apiNodes.length, backendNodes.length, dataNodes.length, 1);
  const edges = Array.from({ length: rowCount }, (_, index) => [
    clientNodes[Math.min(index, clientNodes.length - 1)]?.id,
    apiNodes[Math.min(index, apiNodes.length - 1)]?.id,
    'HTTP',
  ]).concat(Array.from({ length: rowCount }, (_, index) => [
    apiNodes[Math.min(index, apiNodes.length - 1)]?.id,
    backendNodes[Math.min(index, backendNodes.length - 1)]?.id,
    'dispatches',
  ])).concat(Array.from({ length: rowCount }, (_, index) => [
    backendNodes[Math.min(index, backendNodes.length - 1)]?.id,
    dataNodes[Math.min(index, dataNodes.length - 1)]?.id,
    'reads/writes',
  ])).filter(([from, to]) => from && to);

  return <SimpleFlowSvg title="api-diagram" lanes={lanes} nodes={nodes} edges={edges} height={Math.max(320, 130 + rowCount * 84)} />;
}
