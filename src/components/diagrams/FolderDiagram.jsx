import { Maximize2, Minus, Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { allPaths, baseName, normalizePath, wrapLabel } from './diagramData.js';

function pathArea(path) {
  const lower = normalizePath(path).toLowerCase();
  if (/(^|\/)[^/]*(frontend|front-end|client|web|ui)[^/]*(\/|$)|(^|\/)(pages?|components?|component|views?|screens)(\/|$)|\.(jsx|tsx|vue|svelte)$/.test(lower)) {
    return 'frontend';
  }
  if (/(^|\/)[^/]*(backend|server|api)[^/]*(\/|$)|(^|\/)(routes?|controllers?|middleware|models?|schemas?|modules|db|database)(\/|$)|\.(controller|route|model|schema|middleware)\.[cm]?[jt]s$/.test(lower)) {
    return 'backend';
  }
  return 'shared';
}

function createTreeNode(name, path = '', kind = 'dir', depth = 0) {
  return {
    id: path || name,
    name,
    path,
    kind,
    depth,
    children: new Map(),
    sourcePaths: new Set(),
  };
}

function isFilePart(part) {
  return /\.[a-z0-9]+$/i.test(part);
}

function compactRepoParts(parts) {
  if (parts.length >= 3 && /^[A-Za-z0-9_.-]+$/.test(parts[0]) && /^[A-Za-z0-9_.-]+$/.test(parts[1])) {
    return [`${parts[0]}/${parts[1]}`, ...parts.slice(2)];
  }
  return parts;
}

function stripAreaWrapper(parts, area) {
  if (parts.length <= 1) return parts;
  const first = parts[0].toLowerCase();
  if (area === 'frontend' && /(frontend|front-end|client|web|ui)/.test(first)) return parts.slice(1);
  if (area === 'backend' && /(backend|server|api)/.test(first)) return parts.slice(1);
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(parts[0])) return parts.slice(1);
  return parts;
}

function sortedChildren(node) {
  return [...node.children.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function buildTree(paths, title) {
  const root = createTreeNode(title, title);
  const areaNodes = {
    frontend: createTreeNode('Frontend', 'Frontend'),
    backend: createTreeNode('Backend', 'Backend'),
    shared: createTreeNode('Shared / Other', 'Shared / Other'),
  };

  for (const rawPath of paths) {
    const path = normalizePath(rawPath);
    const area = pathArea(path);
    const parts = stripAreaWrapper(compactRepoParts(path.split('/').filter(Boolean)), area);
    if (parts.length === 0) continue;

    root.sourcePaths.add(path);
    let current = areaNodes[area];
    current.sourcePaths.add(path);
    parts.forEach((part, index) => {
      const childPath = `${area}/${parts.slice(0, index + 1).join('/')}`;
      const kind = index === parts.length - 1 && isFilePart(part) ? 'file' : 'dir';
      if (!current.children.has(part)) current.children.set(part, createTreeNode(part, childPath, kind, index + 2));
      current = current.children.get(part);
      current.sourcePaths.add(path);
    });
  }

  for (const area of ['frontend', 'backend', 'shared']) {
    if (areaNodes[area].children.size > 0) root.children.set(area, areaNodes[area]);
  }

  return root;
}

function collectVisibleNodes(root) {
  const nodes = [{ node: root, depth: 0, parent: null, order: 0 }];
  const edges = [];

  function visit(parentNode, depth, parentId) {
    const children = sortedChildren(parentNode);
    children.forEach((child, index) => {
      nodes.push({ node: child, depth, parent: parentId, order: index });
      edges.push([parentId, child.id]);
      if (child.kind === 'dir') visit(child, depth + 1, child.id);
    });
  }

  visit(root, 1, root.id);
  return { nodes, edges };
}

function layoutTree(root) {
  const { nodes, edges } = collectVisibleNodes(root);
  const itemById = new Map(nodes.map((item) => [item.node.id, item]));
  const childIdsByParent = new Map();
  for (const [fromId, toId] of edges) {
    if (!childIdsByParent.has(fromId)) childIdsByParent.set(fromId, []);
    childIdsByParent.get(fromId).push(toId);
  }

  const siblingGap = 18;
  const columnGap = 230;
  const nodeWidth = 190;
  const nodeHeight = 54;

  function measure(id) {
    const children = childIdsByParent.get(id) || [];
    if (children.length === 0) return nodeHeight;
    const childHeight = children.reduce((sum, childId, index) => (
      sum + measure(childId) + (index === 0 ? 0 : siblingGap)
    ), 0);
    return Math.max(nodeHeight, childHeight);
  }

  const positioned = new Map();
  function place(id, left) {
    const item = itemById.get(id);
    const subtreeHeight = measure(id);
    const children = childIdsByParent.get(id) || [];
    positioned.set(id, {
      ...item,
      x: 36 + item.depth * columnGap,
      y: 86 + left + (subtreeHeight - nodeHeight) / 2,
      width: nodeWidth,
      height: nodeHeight,
    });

    let childLeft = left;
    for (const childId of children) {
      place(childId, childLeft);
      childLeft += measure(childId) + siblingGap;
    }
  }

  place(root.id, 0);
  const layoutNodes = [...positioned.values()];
  const maxDepth = Math.max(0, ...layoutNodes.map((item) => item.depth));
  const rightEdge = Math.max(...layoutNodes.map((item) => item.x + nodeWidth));
  const bottomEdge = Math.max(...layoutNodes.map((item) => item.y + nodeHeight));
  const levels = new Map();
  for (const item of layoutNodes) {
    if (!levels.has(item.depth)) levels.set(item.depth, []);
    levels.get(item.depth).push(item);
  }

  return {
    nodes: layoutNodes,
    edges,
    levels,
    width: Math.max(820, rightEdge + 36),
    height: Math.max(420, bottomEdge + 36, 156 + (maxDepth + 1) * 12),
    nodeWidth,
    nodeHeight,
    columnGap,
  };
}

function branchColor(parentName, index) {
  if (parentName === 'Frontend') return '#0284c7';
  if (parentName === 'Backend') return '#059669';
  if (parentName === 'Shared / Other') return '#64748b';
  const colors = ['#2563eb', '#f97316', '#7c3aed', '#0f766e', '#ca8a04', '#db2777'];
  return colors[index % colors.length];
}

function parentAccent(node) {
  if (node.name === 'Frontend') return '#0284c7';
  if (node.name === 'Backend') return '#059669';
  if (node.name === 'Shared / Other') return '#64748b';
  return node.kind === 'dir' ? '#f97316' : '#64748b';
}

function nodeAccent(item, edges, nodes) {
  const parentEdge = edges.find(([, toId]) => toId === item.node.id);
  if (!parentEdge) return parentAccent(item.node);
  const parent = nodes.find((candidate) => candidate.node.id === parentEdge[0]);
  return parent ? parentAccent(parent.node) : parentAccent(item.node);
}

function nodeColors(node) {
  if (node.depth === 0) return { fill: '#eff6ff', stroke: '#2563eb', text: '#0f172a' };
  if (node.name === 'Frontend') return { fill: '#f0f9ff', stroke: '#0284c7', text: '#0f172a' };
  if (node.name === 'Backend') return { fill: '#ecfdf5', stroke: '#059669', text: '#0f172a' };
  if (node.name === 'Shared / Other') return { fill: '#f8fafc', stroke: '#64748b', text: '#0f172a' };
  return node.kind === 'dir'
    ? { fill: '#fff7ed', stroke: '#f97316', text: '#1e293b' }
    : { fill: '#f8fafc', stroke: '#64748b', text: '#475569' };
}

export default function FolderDiagram({ diagram, parsed }) {
  const [selectedArea, setSelectedArea] = useState('all');
  const [zoom, setZoom] = useState(1);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragState = useRef({ pointerId: null, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const scrollerRef = useRef(null);
  const paths = allPaths(diagram, parsed);
  const title = diagram.repository || diagram.title || baseName(parsed.fileName) || 'Project root';
  const fullTree = useMemo(() => buildTree(paths, title), [paths, title]);
  const availableAreas = ['frontend', 'backend', 'shared'].filter((area) => fullTree.children.has(area));
  const activeArea = selectedArea !== 'all' && fullTree.children.has(selectedArea) ? selectedArea : 'all';
  const tree = activeArea === 'all' ? fullTree : fullTree.children.get(activeArea);
  const hasPaths = fullTree.children.size > 0;

  if (!hasPaths) {
    return (
      <div className="grid min-h-48 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
        <p className="text-sm font-semibold text-slate-600">No folder paths were found in this conversion.</p>
      </div>
    );
  }

  const layout = layoutTree(tree);
  const focusedNodeId = hoveredNodeId || selectedNodeId;
  const focusedItem = layout.nodes.find((item) => item.node.id === focusedNodeId);
  const focusedPaths = focusedItem ? [...focusedItem.node.sourcePaths] : [];
  const relatedNodeIds = new Set([focusedNodeId]);
  if (focusedNodeId) {
    layout.edges.forEach(([fromId, toId]) => {
      if (fromId === focusedNodeId) relatedNodeIds.add(toId);
      if (toId === focusedNodeId) relatedNodeIds.add(fromId);
    });
  }
  const buttons = [
    { id: 'all', label: 'All' },
    ...availableAreas.map((area) => ({
      id: area,
      label: area === 'frontend' ? 'Frontend' : area === 'backend' ? 'Backend' : 'Shared',
    })),
  ];

  function handlePointerDown(event) {
    if (!scrollerRef.current) return;
    setIsDragging(true);
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: scrollerRef.current.scrollLeft,
      scrollTop: scrollerRef.current.scrollTop,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    if (!isDragging || !scrollerRef.current || dragState.current.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - dragState.current.startX;
    const deltaY = event.clientY - dragState.current.startY;
    scrollerRef.current.scrollLeft = dragState.current.scrollLeft - deltaX;
    scrollerRef.current.scrollTop = dragState.current.scrollTop - deltaY;
  }

  function stopDragging(event) {
    if (dragState.current.pointerId === event.pointerId) {
      setIsDragging(false);
      dragState.current.pointerId = null;
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-3">
        <div className="text-sm font-semibold text-slate-800">Folder tree</div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1" role="group" aria-label="Folder tree zoom">
            <button
              aria-label="Zoom out"
              className="grid h-8 w-8 place-items-center rounded-md text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={zoom <= 0.5}
              type="button"
              onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.25).toFixed(2))))}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              aria-label="Fit all nodes"
              className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-slate-700 transition hover:bg-white"
              type="button"
              onClick={() => {
                setZoom(1);
                scrollerRef.current?.scrollTo({ left: 0, top: 0 });
              }}
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              {Math.round(zoom * 100)}%
            </button>
            <button
              aria-label="Zoom in"
              className="grid h-8 w-8 place-items-center rounded-md text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={zoom >= 3}
              type="button"
              onClick={() => setZoom((current) => Math.min(3, Number((current + 0.25).toFixed(2))))}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1" role="tablist" aria-label="Folder tree branch">
            {buttons.map((button) => (
              <button
                className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${activeArea === button.id ? 'bg-white text-blue-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-white/70'}`}
                key={button.id}
                type="button"
                onClick={() => {
                  setSelectedArea(button.id);
                  setSelectedNodeId(null);
                  setHoveredNodeId(null);
                }}
              >
                {button.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div
        className={`relative overflow-auto ${isDragging ? 'cursor-grabbing select-none' : 'cursor-grab'}`}
        onPointerCancel={stopDragging}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopDragging}
        ref={scrollerRef}
      >
      {focusedItem ? (
        <div className="pointer-events-none sticky left-3 top-3 z-20 h-0 w-fit max-w-[calc(100%-1.5rem)]">
          <div className="rounded-md border border-slate-300 bg-white/95 px-3 py-2 font-mono text-xs text-slate-800 shadow-md">
            {focusedPaths[0] || focusedItem.node.path}
            {focusedPaths.length > 1 ? ` (+${focusedPaths.length - 1} related paths)` : ''}
          </div>
        </div>
      ) : null}
      <svg
        className="block"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="img"
        aria-label="folder-tree-diagram"
        onClick={() => setSelectedNodeId(null)}
        style={{ width: `${zoom * 100}%`, height: 'auto', aspectRatio: `${layout.width} / ${layout.height}` }}
      >
        <defs>
          <filter id="folder-tree-shadow" x="-12%" y="-18%" width="124%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.10" />
          </filter>
        </defs>
        <rect x="0" y="0" width={layout.width} height={layout.height} fill="#f8fafc" />
        <text x="36" y="42" className="fill-slate-950 text-[18px] font-semibold">{activeArea === 'all' ? 'Project root' : buttons.find((button) => button.id === activeArea)?.label}</text>
        <text x="36" y="64" className="fill-slate-500 text-[12px]">Each vertical band is one folder depth level.</text>

        {[...new Set(layout.nodes.map((item) => item.depth))].map((depth) => {
          const x = 24 + depth * layout.columnGap;
          return (
            <g key={`level-${depth}`}>
              <rect x={x} y="76" width={layout.columnGap - 24} height={layout.height - 96} rx="8" fill={depth % 2 === 0 ? '#ffffff' : '#f1f5f9'} stroke="#e2e8f0" />
              <text x={x + 12} y="94" className="fill-slate-400 text-[10px] font-semibold">Level {depth + 1}</text>
            </g>
          );
        })}

        {[...new Set(layout.edges.map(([fromId]) => fromId))].map((fromId, branchIndex) => {
          const parent = layout.nodes.find((item) => item.node.id === fromId);
          const children = layout.edges
            .filter(([edgeFromId]) => edgeFromId === fromId)
            .map(([, toId]) => layout.nodes.find((item) => item.node.id === toId))
            .filter(Boolean);
          if (!parent || children.length === 0) return null;

          const parentX = parent.x + layout.nodeWidth;
          const parentY = parent.y + layout.nodeHeight / 2;
          const childX = children[0].x;
          const trunkX = parentX + (childX - parentX) / 2;
          const childCenters = children.map((child) => child.y + layout.nodeHeight / 2);
          const topY = Math.min(parentY, ...childCenters);
          const bottomY = Math.max(parentY, ...childCenters);
          const color = branchColor(parent.node.name, branchIndex);

          return (
            <g
              key={`edge-parent-${fromId}`}
              style={{ opacity: focusedNodeId && fromId !== focusedNodeId && !children.some((child) => child.node.id === focusedNodeId) ? 0.12 : 1, transition: 'opacity 160ms ease' }}
            >
              <line x1={parentX} x2={trunkX} y1={parentY} y2={parentY} stroke={color} strokeWidth="2.2" />
              {children.length > 1 ? <line x1={trunkX} x2={trunkX} y1={topY} y2={bottomY} stroke={color} strokeWidth="2.2" /> : null}
              {children.map((child, index) => {
                const childY = child.y + layout.nodeHeight / 2;
                return <line key={`child-${fromId}-${index}`} x1={trunkX} x2={child.x} y1={childY} y2={childY} stroke={color} strokeWidth="2.2" />;
              })}
            </g>
          );
        })}

        {layout.nodes.map((item) => {
          const colors = nodeColors(item.node);
          const accent = nodeAccent(item, layout.edges, layout.nodes);
          return (
            <g
              className={`folder-tree-node folder-tree-node--${item.node.kind}`}
              key={item.node.id}
              onMouseEnter={() => setHoveredNodeId(item.node.id)}
              onMouseLeave={() => setHoveredNodeId(null)}
              onClick={(event) => {
                event.stopPropagation();
                setSelectedNodeId(item.node.id);
              }}
              style={{ cursor: 'pointer', opacity: focusedNodeId && !relatedNodeIds.has(item.node.id) ? 0.18 : 1, transition: 'opacity 160ms ease' }}
            >
              <title>{[...item.node.sourcePaths][0] || item.node.path}</title>
              <rect className="folder-node-surface" x={item.x} y={item.y} width={layout.nodeWidth} height={layout.nodeHeight} rx="8" fill={colors.fill} stroke={colors.stroke} strokeWidth={selectedNodeId === item.node.id ? 3.2 : 1.6} filter="url(#folder-tree-shadow)" />
              <rect x={item.x} y={item.y} width="6" height={layout.nodeHeight} rx="3" fill={accent} />
              <text x={item.x + 16} y={item.y + 24} className="folder-node-title text-[13px] font-semibold" fill={colors.text}>{wrapLabel(item.node.name, 24)}</text>
              <text x={item.x + 16} y={item.y + 42} className="folder-node-kind fill-slate-500 text-[10px]">{item.node.kind === 'dir' ? 'folder node' : 'file node'}</text>
            </g>
          );
        })}
      </svg>
      </div>
    </div>
  );
}
