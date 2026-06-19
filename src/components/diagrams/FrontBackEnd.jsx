import SimpleFlowSvg from './SimpleFlowSvg.jsx';
import {
  allPaths,
  allText,
  baseName,
  pathDetail,
  pickPaths,
  typedDiagramContent,
  uniqueBy,
  wrapLabel,
} from './diagramData.js';

const requestMethods = ['get', 'post', 'put', 'patch', 'delete'];
const sourcePathPattern = /\.(cjs|mjs|js|jsx|ts|tsx|json)$/i;

function fileText(document) {
  return [
    document?.path,
    ...(document?.blocks || []).map((block) => [block.kind, block.text, block.body].filter(Boolean).join(' ')),
  ].filter(Boolean).join('\n');
}

function normalizeEndpoint(value) {
  const raw = String(value || '')
    .replace(/\$\{[^}]+\}/g, ':value')
    .split(/[?#]/)[0]
    .trim();
  if (!raw) return '';

  try {
    const url = new URL(raw);
    return normalizeEndpoint(url.pathname);
  } catch {
    const path = raw.replace(/^['"`]|['"`]$/g, '').replace(/^\.?\//, '/');
    return path.startsWith('/') ? path.replace(/\/+/g, '/').replace(/\/$/, '') || '/' : `/${path}`;
  }
}

function endpointKey(endpoint) {
  return normalizeEndpoint(endpoint).replace(/^\/api(?=\/|$)/i, '') || '/';
}

function isEndpointMatch(left, right) {
  const a = endpointKey(left);
  const b = endpointKey(right);
  return a === b || a.endsWith(b) || b.endsWith(a);
}

function methodLabel(method, endpoint) {
  return `${method ? method.toUpperCase() : 'API'} ${normalizeEndpoint(endpoint)}`.trim();
}

function labelFromPath(path, fallback = 'source') {
  const name = baseName(path);
  if (/routes?\.[cm]?[jt]sx?$/i.test(name) || /(^|\/)routes?(\/|$)/i.test(path)) return 'route file';
  if (/middleware\.[cm]?[jt]sx?$/i.test(name) || /(^|\/)middleware(\/|$)/i.test(path)) return 'middleware';
  if (/controller\.[cm]?[jt]sx?$/i.test(name) || /(^|\/)controllers?(\/|$)/i.test(path)) return 'controller';
  return fallback;
}

function componentNameFromRecord(record) {
  const text = record.text || '';
  const explicit = text.match(/\bexport\s+default\s+function\s+([A-Z][A-Za-z0-9_]*)/)
    || text.match(/\bfunction\s+([A-Z][A-Za-z0-9_]*)\s*\(/)
    || text.match(/\bconst\s+([A-Z][A-Za-z0-9_]*)\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/)
    || text.match(/\bclass\s+([A-Z][A-Za-z0-9_]*)\s+extends\b/);
  if (explicit) return explicit[1];

  return baseName(record.path).replace(/\.[cm]?[jt]sx?$/i, '');
}

function usesReturnedData(record) {
  const text = record.text || '';
  return /\bawait\s+[A-Za-z_$][\w$]*\s*\(/.test(text)
    || /\b(?:then|set[A-Z][A-Za-z0-9_]*)\s*\(/.test(text)
    || /\bresult\.[A-Za-z_$][\w$]*\b/.test(text)
    || /\buseState\s*\(/.test(text);
}

function repositoryRoleForPath(path, repositories) {
  const normalized = String(path || '').replaceAll('\\', '/').toLowerCase();
  if (!Array.isArray(repositories) || repositories.length === 0) return '';
  if (repositories.length === 1 && repositories[0]?.role) return String(repositories[0].role).toLowerCase();

  const match = repositories.find((repository) => {
    const repoPath = String(repository.repository || '').replaceAll('\\', '/').toLowerCase();
    return repoPath && (normalized === repoPath || normalized.startsWith(`${repoPath}/`));
  });
  return String(match?.role || '').toLowerCase();
}

function scoreRecord(record, repositories) {
  const path = record.path.toLowerCase();
  const text = record.text.toLowerCase();
  const role = repositoryRoleForPath(record.path, repositories);
  const frontend = [
    role === 'frontend' || role === 'fullstack' ? 5 : 0,
    /(^|\/)[^/]*(frontend|front-end)[^/]*(\/|$)/.test(path) ? 4 : 0,
    /(^|\/)(client|web|ui|pages|components?|views)(\/|$)/.test(path) ? 3 : 0,
    /\.(jsx|tsx|vue|svelte)$/.test(path) ? 3 : 0,
    /\b(react|vite|next\.js|component|jsx|tsx|browser|dom)\b/.test(text) ? 2 : 0,
    /\b(fetch|axios)\b/.test(text) ? 2 : 0,
  ].reduce((sum, value) => sum + value, 0);
  const backend = [
    role === 'backend' || role === 'fullstack' ? 5 : 0,
    /(^|\/)[^/]*(backend|server)[^/]*(\/|$)/.test(path) ? 4 : 0,
    /(^|\/)(api|routes?|controllers?|services?|models?|schemas?|middleware|db|database)(\/|$)/.test(path) ? 3 : 0,
    /\.(controller|route|model|schema|service|middleware)\.[cm]?[jt]sx?$/.test(path) ? 3 : 0,
    /\b(express|fastify|koa|nestjs|mongoose|prisma|sequelize|router|controller|middleware|schema)\b/.test(text) ? 2 : 0,
  ].reduce((sum, value) => sum + value, 0);

  return { frontend, backend, role };
}

function extractApiCalls(record, scores) {
  if (scores.backend > scores.frontend) return [];
  const calls = [];
  const text = record.text;
  const patterns = [
    /\bfetch\s*\(\s*([^,\n]+)(?:,\s*\{([\s\S]*?)\})?/gi,
    /\baxios\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi,
    /\bapi\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi,
    /\baxios\s*\(\s*['"`]([^'"`]+)['"`]/gi,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (pattern.source.startsWith('\\bfetch')) {
        const endpoint = normalizeEndpoint(match[1]);
        const options = match[2] || '';
        const methodMatch = options.match(/\bmethod\s*:\s*['"`](get|post|put|patch|delete)['"`]/i);
        if (endpoint) calls.push({ ...record, method: methodMatch?.[1] || 'request', endpoint, key: endpointKey(endpoint) });
        continue;
      }

      const method = requestMethods.includes(String(match[1]).toLowerCase()) ? match[1] : '';
      const endpoint = normalizeEndpoint(method ? match[2] : match[1]);
      if (endpoint) calls.push({ ...record, method: method || 'request', endpoint, key: endpointKey(endpoint) });
    }
  }

  return calls;
}

function extractUiConsumers(record, scores) {
  if (scores.backend > scores.frontend) return [];
  if (!/\.(jsx|tsx|vue|svelte)$/i.test(record.path) && !/(^|\/)(pages|components?|views)(\/|$)/i.test(record.path)) return [];

  const componentName = componentNameFromRecord(record);
  const dataHints = [...record.text.matchAll(/\bset([A-Z][A-Za-z0-9_]*)\s*\(/g)]
    .map((match) => match[1])
    .slice(0, 2);
  const detail = dataHints.length
    ? `uses ${dataHints.join(', ')}`
    : usesReturnedData(record)
      ? 'uses API data'
      : pathDetail(record.path);

  return [{ ...record, name: componentName, detail }];
}

function serviceFunctionFromCall(call) {
  const match = call.text.match(/\bexport\s+async\s+function\s+([A-Za-z_$][\w$]*)\s*\(/)
    || call.text.match(/\basync\s+function\s+([A-Za-z_$][\w$]*)\s*\(/);
  return match?.[1] || baseName(call.path).replace(/\.[cm]?[jt]sx?$/i, '');
}

function extractBackendRoutes(record, scores) {
  if (scores.frontend > scores.backend) return [];
  const routes = [];
  const routePattern = /\b(?:router|app)\.(get|post|put|patch|delete|use)\s*\(\s*['"`]([^'"`]+)['"`]/gi;

  for (const match of record.text.matchAll(routePattern)) {
    const endpoint = normalizeEndpoint(match[2]);
    if (endpoint) routes.push({ ...record, method: match[1], endpoint, key: endpointKey(endpoint) });
  }

  return routes;
}

function extractMiddlewareNames(record, scores) {
  if (scores.frontend > scores.backend) return [];
  const names = new Set();
  const text = record.text;
  const routeCallPattern = /\b(?:router|app)\.(?:get|post|put|patch|delete|use)\s*\(\s*['"`][^'"`]+['"`]\s*,([\s\S]*?)\)/gi;

  for (const match of text.matchAll(routeCallPattern)) {
    const args = match[1]
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    for (const arg of args.slice(0, -1)) {
      const name = arg.match(/^([A-Za-z_$][\w$]*)/)?.[1];
      if (name && !/^asyncHandler$/i.test(name)) names.add(name);
    }
  }

  const exportNames = [...text.matchAll(/\bexport\s+(?:const|function)\s+([A-Za-z_$][\w$]*)/g)]
    .map((match) => match[1])
    .filter((name) => /middleware|validate|auth|guard|cors|handler/i.test(name));
  exportNames.forEach((name) => names.add(name));

  return [...names].map((name) => ({ ...record, name }));
}

function extractControllerNames(record, scores) {
  if (scores.frontend > scores.backend) return [];
  const names = new Set();
  const text = record.text;
  const exportPattern = /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|\bexport\s+const\s+([A-Za-z_$][\w$]*)\s*=/g;
  for (const match of text.matchAll(exportPattern)) {
    const name = match[1] || match[2];
    if (name && /(create|convert|get|post|put|patch|delete|handle|controller|repository|run)/i.test(name)) names.add(name);
  }

  const routeHandlerPattern = /\b(?:router|app)\.(?:get|post|put|patch|delete)\s*\(\s*['"`][^'"`]+['"`]\s*,([\s\S]*?)\)/gi;
  for (const match of text.matchAll(routeHandlerPattern)) {
    const handler = match[1].split(',').map((part) => part.trim()).filter(Boolean).at(-1) || '';
    const name = handler.match(/([A-Za-z_$][\w$]*)\s*\)?$/)?.[1];
    if (name && !/^asyncHandler$/i.test(name)) names.add(name);
  }

  return [...names].map((name) => ({ ...record, name }));
}

function extractDataStoreNames(record, scores) {
  if (scores.frontend > scores.backend) return [];
  const names = new Set();
  const text = record.text;

  for (const match of text.matchAll(/mongoose\.model\s*\(\s*['"`]([^'"`]+)['"`]/gi)) {
    names.add(match[1]);
  }

  if (names.size === 0 && /(^|\/)(models?|schemas?|repositories?)(\/|$)|\.(model|schema)\.[cm]?[jt]sx?$/i.test(record.path)) {
    names.add(baseName(record.path).replace(/\.(model|schema)?\.?[cm]?[jt]sx?$/i, ''));
  }

  return [...names].map((name) => ({ ...record, name }));
}

function makeRecords(diagram, parsed, activeView) {
  const documentMap = new Map([
    ...parsed.documents,
    ...(activeView?.documents || []),
  ].map((document) => [String(document.path || ''), fileText(document)]));
  const paths = allPaths(diagram, parsed).filter((path) => sourcePathPattern.test(path));

  return uniqueBy(paths, (path) => path).map((path) => ({
    path,
    text: documentMap.get(path) || path,
  }));
}

function node(id, lane, row, label, detail, path) {
  return { id, lane, row, label: wrapLabel(label, 30), detail, path };
}

function sourceFileDetail(filePath) {
  return baseName(filePath) || filePath || 'unknown source';
}

function resolveDefinitionPath(item, records) {
  if (!item?.name) return item;
  const escapedName = item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const definitionPattern = new RegExp(`\\b(?:export\\s+)?(?:async\\s+)?(?:function|const|let|var)\\s+${escapedName}\\b`);
  const definition = records.find((record) => definitionPattern.test(record.text));
  return definition ? { ...item, path: definition.path } : item;
}

export default function FrontBackEnd({ activeView, diagram, parsed }) {
  const sourceFacts = diagram.sourceFacts || {};
  const records = makeRecords(diagram, parsed, activeView);
  const text = `${typedDiagramContent(diagram, 'front-backend')}\n${allText(diagram, parsed, activeView)}`;
  const scored = records.map((record) => ({ record, scores: scoreRecord(record, diagram.repositories) }));
  const perFileCalls = scored.flatMap(({ record, scores }) => extractApiCalls(record, scores));
  const perFileConsumers = scored.flatMap(({ record, scores }) => extractUiConsumers(record, scores));
  const perFileRoutes = scored.flatMap(({ record, scores }) => extractBackendRoutes(record, scores));
  const perFileMiddleware = scored.flatMap(({ record, scores }) => extractMiddlewareNames(record, scores));
  const perFileControllers = scored.flatMap(({ record, scores }) => extractControllerNames(record, scores));
  const perFileDataStores = scored.flatMap(({ record, scores }) => extractDataStoreNames(record, scores));
  const fallbackScores = { frontend: 1, backend: 1 };
  const calls = uniqueBy(
    (sourceFacts.clientCalls?.length ? sourceFacts.clientCalls : perFileCalls.length ? perFileCalls : extractApiCalls({ path: '<diagram>', text }, fallbackScores)),
    (call) => `${call.path}:${call.method}:${call.key || endpointKey(call.endpoint)}`
  ).slice(0, 100);
  const consumers = uniqueBy(
    sourceFacts.components?.length ? sourceFacts.components : perFileConsumers.length ? perFileConsumers : extractUiConsumers({ path: '<diagram>', text }, fallbackScores),
    (consumer) => `${consumer.path}:${consumer.name}`
  ).slice(0, 20);
  const routes = uniqueBy(
    (sourceFacts.routes?.length ? sourceFacts.routes : perFileRoutes.length ? perFileRoutes : extractBackendRoutes({ path: '<diagram>', text }, fallbackScores)),
    (route) => `${route.path}:${route.method}:${route.key || endpointKey(route.endpoint)}`
  ).slice(0, 250);
  const middlewares = uniqueBy(
    sourceFacts.middlewares?.length ? sourceFacts.middlewares : perFileMiddleware.length ? perFileMiddleware : extractMiddlewareNames({ path: '<diagram>', text }, fallbackScores),
    (middleware) => `${middleware.path}:${middleware.name}`
  ).filter((middleware) => !/^(next|req|res|request|response|router|app|asyncHandler)$/i.test(middleware.name)).map((middleware) => resolveDefinitionPath(middleware, records)).slice(0, 100);
  const controllers = uniqueBy(
    sourceFacts.controllers?.length ? sourceFacts.controllers : perFileControllers.length ? perFileControllers : extractControllerNames({ path: '<diagram>', text }, fallbackScores),
    (controller) => `${controller.path}:${controller.name}`
  ).filter((controller) => !/^(next|req|res|request|response|router|app|asyncHandler)$/i.test(controller.name)).map((controller) => resolveDefinitionPath(controller, records)).slice(0, 250);
  const dataStores = uniqueBy(
    sourceFacts.models?.length ? sourceFacts.models : perFileDataStores.length ? perFileDataStores : extractDataStoreNames({ path: '<diagram>', text }, fallbackScores),
    (store) => `${store.path}:${store.name}`
  ).slice(0, 40);
  const matchedCalls = calls.filter((call) => routes.some((route) => isEndpointMatch(call.endpoint, route.endpoint)));
  const endpointItems = (routes.length ? routes : matchedCalls.length ? matchedCalls : calls).slice(0, 250);

  const paths = records.map((record) => record.path);
  const frontendPaths = uniqueBy(scored
    .filter(({ record, scores }) => (
      scores.frontend > scores.backend
      || /(^|\/)(client|web|ui|pages|components?|views)(\/|$)/i.test(record.path)
      || /\.(jsx|tsx|vue|svelte)$/i.test(record.path)
    ))
    .map(({ record }) => record.path), (path) => path);
  const routePaths = uniqueBy(scored
    .filter(({ record, scores }) => scores.backend >= scores.frontend && (
      /(^|\/)(api|routes?)(\/|$)/i.test(record.path)
      || /\.route\.[cm]?[jt]sx?$/i.test(record.path)
    ))
    .map(({ record }) => record.path), (path) => path);
  const middlewarePaths = uniqueBy(scored
    .filter(({ record, scores }) => scores.backend >= scores.frontend && (
      /(^|\/)middleware(\/|$)/i.test(record.path)
      || /\.middleware\.[cm]?[jt]sx?$/i.test(record.path)
    ))
    .map(({ record }) => record.path), (path) => path);
  const controllerPaths = uniqueBy(scored
    .filter(({ record, scores }) => scores.backend >= scores.frontend && (
      /(^|\/)controllers?(\/|$)/i.test(record.path)
      || /\.controller\.[cm]?[jt]sx?$/i.test(record.path)
    ))
    .map(({ record }) => record.path), (path) => path);
  const dataPaths = uniqueBy(scored
    .filter(({ record, scores }) => scores.backend >= scores.frontend && (
      /(^|\/)(models?|schemas?|db|database|repositories?)(\/|$)/i.test(record.path)
      || /\.(model|schema)\.[cm]?[jt]sx?$/i.test(record.path)
      || /\b(mongoose|mongodb|prisma|sequelize|mysql|postgres|sqlite)\b/i.test(record.text)
    ))
    .map(({ record }) => record.path), (path) => path);

  const fallbackFrontend = pickPaths(paths, [/(^|\/)(client|web|ui|pages|components?|views)(\/|$)/i, /\.(jsx|tsx|vue|svelte)$/i], 3);
  const fallbackRoutes = pickPaths(paths, [/(^|\/)(api|routes?)(\/|$)/i, /routes?\.[cm]?[jt]sx?$/i], 3);
  const fallbackMiddleware = pickPaths(paths, [/(^|\/)middleware(\/|$)/i, /middleware\.[cm]?[jt]sx?$/i], 3);
  const fallbackControllers = pickPaths(paths, [/(^|\/)controllers?(\/|$)/i, /controller\.[cm]?[jt]sx?$/i], 3);
  const fallbackData = pickPaths(paths, [/(^|\/)(models?|schemas?|db|database|repositories?)(\/|$)/i, /\.(model|schema)\.[cm]?[jt]sx?$/i], 3);
  const clients = uniqueBy([...(frontendPaths.length ? frontendPaths : fallbackFrontend), ...calls.map((call) => call.path)], (path) => path).slice(0, 3);
  const routeFiles = uniqueBy([...(routePaths.length ? routePaths : routes.map((route) => route.path)), ...routes.map((route) => route.path), ...fallbackRoutes], (path) => path).slice(0, 5);
  const middlewareFiles = uniqueBy([...middlewarePaths, ...middlewares.map((middleware) => middleware.path), ...fallbackMiddleware], (path) => path).slice(0, 5);
  const controllerFiles = uniqueBy([...controllerPaths, ...controllers.map((controller) => controller.path), ...fallbackControllers], (path) => path).slice(0, 5);

  const clientNodes = consumers.length
    ? consumers.map((item, index) => node(`client-${index}`, 'client', index, item.name, sourceFileDetail(item.path), item.path))
    : clients.map((path, index) => {
      const call = calls.find((item) => item.path === path);
      return node(`client-${index}`, 'client', index, call ? serviceFunctionFromCall(call) : baseName(path).replace(/\.[cm]?[jt]sx?$/i, ''), call ? `fetches ${methodLabel(call.method, call.endpoint)}` : pathDetail(path), path);
    });
  const routeNodes = endpointItems.length
    ? endpointItems.map((item, index) => node(`route-${index}`, 'route', index, methodLabel(item.method, item.endpoint), sourceFileDetail(item.path), item.path))
    : routeFiles.slice(0, 3).map((path, index) => node(`route-${index}`, 'route', index, baseName(path), labelFromPath(path, pathDetail(path)), path));
  const middlewareNodes = middlewares.length
    ? middlewares.map((item, index) => node(`middleware-${index}`, 'middleware', index, item.name, sourceFileDetail(item.path), item.path))
    : middlewareFiles.map((path, index) => node(`middleware-${index}`, 'middleware', index, baseName(path), labelFromPath(path, pathDetail(path)), path));
  const controllerNodes = controllers.length
    ? controllers.map((item, index) => node(`controller-${index}`, 'controller', index, item.name, sourceFileDetail(item.path), item.path))
    : controllerFiles.map((path, index) => node(`controller-${index}`, 'controller', index, baseName(path), labelFromPath(path, pathDetail(path)), path));
  const dataFiles = uniqueBy([...dataPaths, ...dataStores.map((store) => store.path), ...fallbackData], (path) => path).slice(0, 5);
  const occupiedDataRows = new Set();
  const dataRowByName = new Map(dataStores.map((store, fallbackIndex) => {
    const storeKey = `${store.path}:${store.name}`;
    const routeIndex = endpointItems.findIndex((route) => (route.dataStores || []).some((item) => `${item.path}:${item.name}` === storeKey));
    let row = routeIndex >= 0 ? routeIndex : fallbackIndex;
    while (occupiedDataRows.has(row)) row += 1;
    occupiedDataRows.add(row);
    return [storeKey, row];
  }));
  const dataNodes = dataStores.length
    ? dataStores.map((item, index) => node(`data-${index}`, 'data', dataRowByName.get(`${item.path}:${item.name}`) ?? index, item.name, sourceFileDetail(item.path), item.path))
    : dataFiles.map((path, index) => node(`data-${index}`, 'data', index, baseName(path).replace(/\.(model|schema)?\.?[cm]?[jt]sx?$/i, ''), pathDetail(path), path));
  const lanes = [
    { id: 'client', label: 'UI / Fetch', x: 50, color: '#0284c7', tint: '#f0f9ff' },
    { id: 'route', label: 'Route Method', x: 380, color: '#7c3aed', tint: '#f5f3ff' },
    { id: 'middleware', label: 'Middleware', x: 710, color: '#ca8a04', tint: '#fefce8' },
    { id: 'controller', label: controllers.some((item) => item.inline) ? 'Route Handler / Controller' : 'Controller', x: 1040, color: '#dc2626', tint: '#fef2f2' },
    { id: 'data', label: 'Data Store', x: 1370, color: '#0f766e', tint: '#f0fdfa' },
  ];
  const nodes = [...clientNodes, ...routeNodes, ...middlewareNodes, ...controllerNodes, ...dataNodes];
  const rowCount = Math.max(clientNodes.length, routeNodes.length, middlewareNodes.length, controllerNodes.length, dataNodes.length, 1);
  const rowNode = (items, index) => items[Math.min(index, items.length - 1)]?.id;
  const middlewareNodeByName = new Map(middlewares.map((item, index) => [`${item.path}:${item.name}`, middlewareNodes[index]?.id]));
  const controllerNodeByName = new Map(controllers.map((item, index) => [item.routeKey || `${item.path}:${item.name}`, controllerNodes[index]?.id]));
  const dataNodeByName = new Map(dataStores.map((item, index) => [`${item.path}:${item.name}`, dataNodes[index]?.id]));
  const requestEdges = endpointItems.flatMap((route, index) => {
    const routeNode = routeNodes[index]?.id;
    const clientNode = rowNode(clientNodes, index);
    const middlewareRefs = route.middlewareFunctions?.length
      ? route.middlewareFunctions
      : (route.middleware || []).map((name) => middlewares.find((item) => item.name === name)).filter(Boolean);
    const middlewareChain = middlewareRefs.map((item) => middlewareNodeByName.get(`${item.path}:${item.name}`)).filter(Boolean);
    const controllerNode = controllerNodeByName.get(route.routeKey || `${route.handlerPath || route.path}:${route.handler}`) || rowNode(controllerNodes, index);
    const chain = [routeNode, ...middlewareChain, controllerNode].filter(Boolean);
    return [
      clientNode && routeNode ? [clientNode, routeNode, 'fetch'] : null,
      ...chain.slice(0, -1).map((from, chainIndex) => [from, chain[chainIndex + 1], chainIndex === 0 && middlewareChain.length ? 'uses' : 'passes request']),
    ].filter(Boolean);
  });
  const dataEdges = endpointItems.flatMap((route, index) => {
    const controllerNode = controllerNodeByName.get(route.routeKey || `${route.handlerPath || route.path}:${route.handler}`) || rowNode(controllerNodes, index);
    return (route.dataStores || []).flatMap((store) => {
      const dataNode = dataNodeByName.get(`${store.path}:${store.name}`);
      return dataNode && controllerNode
        ? [[controllerNode, dataNode, 'queries'], [dataNode, controllerNode, 'data']]
        : [];
    });
  });
  const responseEdges = Array.from({ length: rowCount }, (_, index) => [
    [rowNode(controllerNodes, index), rowNode(routeNodes, index), 'res.json'],
    [rowNode(routeNodes, index), rowNode(clientNodes, index), 'JSON'],
  ]).flat();
  const edges = [...requestEdges, ...dataEdges, ...responseEdges].filter(([from, to]) => from && to);

  return <SimpleFlowSvg title="front-backend-diagram" lanes={lanes} nodes={nodes} edges={edges} height={Math.max(320, 130 + rowCount * 84)} />;
}
