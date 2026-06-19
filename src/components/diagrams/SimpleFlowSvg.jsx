import { wrapLabel } from './diagramData.js';
import { useEffect, useRef, useState } from 'react';

export default function SimpleFlowSvg({ title, lanes, nodes, edges, height = 360 }) {
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedConnectorId, setSelectedConnectorId] = useState(null);
  const [nodePositions, setNodePositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [showLabels, setShowLabels] = useState(true);
  const [containerWidth, setContainerWidth] = useState(1200);
  const containerRef = useRef(null);
  const compactView = containerWidth < 760;
  const labelsVisible = showLabels && !compactView;
  const width = Math.max(760, ...lanes.map((lane) => lane.x + 230));
  const nodeWidth = 190;
  const nodeHeight = 58;
  const positions = new Map(nodes.map((node) => [
    node.id,
    {
      x: lanes.find((lane) => lane.id === node.lane)?.x ?? 40,
      y: 86 + node.row * 82,
      ...(nodePositions[node.id] || {}),
    },
  ]));
  const seenEdges = new Set();
  const deduplicatedEdges = edges.filter(([fromId, toId, label]) => {
    const key = `${fromId}\u0000${toId}\u0000${String(label || '').trim().toLowerCase()}`;
    if (seenEdges.has(key)) return false;
    seenEdges.add(key);
    return true;
  });
  const edgeRecords = deduplicatedEdges.map(([fromId, toId, label], index) => {
    const from = positions.get(fromId);
    const to = positions.get(toId);
    if (!from || !to) return null;
    const sameOrBack = to.x <= from.x;
    return {
      id: `${fromId}-${toId}-${index}`,
      index,
      fromId,
      toId,
      label,
      from,
      to,
      fromSide: sameOrBack ? 'left' : 'right',
      toSide: sameOrBack ? 'right' : 'left',
      sameOrBack,
    };
  }).filter(Boolean);
  const portGroups = new Map();
  const lanePairGroups = new Map();
  edgeRecords.forEach((edge) => {
    for (const key of [`${edge.fromId}:${edge.fromSide}`, `${edge.toId}:${edge.toSide}`]) {
      if (!portGroups.has(key)) portGroups.set(key, []);
      portGroups.get(key).push(edge.index);
    }
    const pairKey = `${edge.from.x}:${edge.to.x}`;
    if (!lanePairGroups.has(pairKey)) lanePairGroups.set(pairKey, []);
    lanePairGroups.get(pairKey).push(edge.index);
  });
  function portOffset(nodeId, side, edgeIndex) {
    const group = portGroups.get(`${nodeId}:${side}`) || [edgeIndex];
    const position = group.indexOf(edgeIndex);
    const gap = Math.min(10, 38 / Math.max(group.length - 1, 1));
    return (position - (group.length - 1) / 2) * gap;
  }
  const connectors = edgeRecords.map((edge) => {
    const { fromId, toId, label, from, to, sameOrBack } = edge;
    const startX = sameOrBack ? from.x : from.x + nodeWidth;
    const startY = from.y + nodeHeight / 2 + portOffset(fromId, edge.fromSide, edge.index);
    const endX = sameOrBack ? to.x + nodeWidth : to.x;
    const endY = to.y + nodeHeight / 2 + portOffset(toId, edge.toSide, edge.index);
    const sourceNode = nodes.find((node) => node.id === fromId);
    const sourceLane = lanes.find((lane) => lane.id === sourceNode?.lane);
    const lineColor = sourceLane?.color || '#475569';
    const pairKey = `${from.x}:${to.x}`;
    const pairIndex = [...lanePairGroups.keys()].indexOf(pairKey);
    const midX = startX + (endX - startX) / 2;
    const detourY = 72 + (pairIndex % 2) * 8;
    const path = sameOrBack
      ? `M ${startX} ${startY} H ${startX - 44} V ${detourY} H ${endX + 44} V ${endY} H ${endX}`
      : `M ${startX} ${startY} H ${midX} V ${endY} H ${endX}`;
    const labelText = wrapLabel(label, 22);
    const labelWidth = Math.max(46, labelText.length * 6 + 14);
    return {
      id: edge.id,
      fromId,
      toId,
      label,
      labelText,
      labelWidth,
      labelX: sameOrBack ? startX - labelWidth - 10 : startX + 10,
      labelY: startY - 8,
      lineColor,
      markerId: `${title}-arrow-${sourceLane?.id}`,
      lanePairKey: pairKey,
      path,
    };
  }).filter(Boolean);
  const labelGroups = new Map();
  for (const connector of connectors.filter((item) => item.label)) {
    const key = `${connector.lanePairKey}:${String(connector.label).trim().toLowerCase()}`;
    if (!labelGroups.has(key)) labelGroups.set(key, []);
    labelGroups.get(key).push(connector);
  }
  for (const group of labelGroups.values()) {
    const labelOwner = [...group].sort((left, right) => (
      Math.abs(left.labelY - height / 2) - Math.abs(right.labelY - height / 2)
    ))[0];
    group.forEach((connector) => {
      connector.showLabel = connector.id === labelOwner.id;
    });
  }
  const occupiedLabels = [];
  for (const connector of connectors.filter((item) => item.label && item.showLabel)) {
    const offsets = [0, -22, 22, -44, 44, -66, 66, -88, 88];
    const baseY = connector.labelY;
    for (const offset of offsets) {
      const candidateY = Math.max(72, Math.min(height - 10, baseY + offset));
      const candidate = {
        left: connector.labelX,
        right: connector.labelX + connector.labelWidth,
        top: candidateY - 15,
        bottom: candidateY + 5,
      };
      const overlaps = occupiedLabels.some((placed) => (
        candidate.left < placed.right + 4
        && candidate.right + 4 > placed.left
        && candidate.top < placed.bottom + 4
        && candidate.bottom + 4 > placed.top
      ));
      if (!overlaps) {
        connector.labelY = candidateY;
        occupiedLabels.push(candidate);
        break;
      }
    }
  }
  const hoveredNode = nodes.find((node) => node.id === hoveredNodeId);
  const selectedConnector = connectors.find((connector) => connector.id === selectedConnectorId);
  const focusedNodeId = hoveredNodeId || selectedNodeId;
  const relatedNodeIds = new Set(selectedConnector ? [selectedConnector.fromId, selectedConnector.toId] : [focusedNodeId]);
  if (focusedNodeId && !selectedConnector) {
    connectors.forEach((connector) => {
      if (connector.fromId === focusedNodeId) relatedNodeIds.add(connector.toId);
      if (connector.toId === focusedNodeId) relatedNodeIds.add(connector.fromId);
    });
  }
  function connectorIsDimmed(connector) {
    if (selectedConnectorId) return connector.id !== selectedConnectorId;
    return Boolean(focusedNodeId && connector.fromId !== focusedNodeId && connector.toId !== focusedNodeId);
  }

  function pointerPosition(event) {
    const svg = event.currentTarget.ownerSVGElement;
    const bounds = svg.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * width / bounds.width,
      y: (event.clientY - bounds.top) * height / bounds.height,
    };
  }

  function startDrag(event, node) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const pointer = pointerPosition(event);
    const position = positions.get(node.id);
    setDragging({ id: node.id, offsetX: pointer.x - position.x, offsetY: pointer.y - position.y });
  }

  function moveNode(event, node) {
    if (dragging?.id !== node.id) return;
    const pointer = pointerPosition(event);
    const candidate = {
      x: Math.max(8, Math.min(width - nodeWidth - 8, pointer.x - dragging.offsetX)),
      y: Math.max(72, Math.min(height - nodeHeight - 8, pointer.y - dragging.offsetY)),
    };
    const overlaps = nodes.some((other) => {
      if (other.id === node.id) return false;
      const otherPosition = positions.get(other.id);
      return candidate.x < otherPosition.x + nodeWidth + 8
        && candidate.x + nodeWidth + 8 > otherPosition.x
        && candidate.y < otherPosition.y + nodeHeight + 8
        && candidate.y + nodeHeight + 8 > otherPosition.y;
    });
    if (!overlaps) setNodePositions((current) => ({ ...current, [node.id]: candidate }));
  }

  function resetView() {
    setNodePositions({});
    setDragging(null);
    setHoveredNodeId(null);
    setSelectedNodeId(null);
    setSelectedConnectorId(null);
    setZoom(1);
    setShowLabels(true);
  }

  function changeZoom(amount) {
    setZoom((current) => Math.max(0.5, Math.min(2.5, Number((current + amount).toFixed(2)))));
  }

  useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative overflow-auto rounded-lg border border-slate-200 bg-white" ref={containerRef}>
      <div className="sticky right-3 top-3 z-30 ml-auto flex h-0 w-fit max-w-[calc(100%-1.5rem)] -translate-x-3 items-start gap-1" aria-label="Diagram view controls">
        <div className="flex flex-wrap items-center justify-end rounded-md border border-slate-300 bg-white p-1 shadow-sm">
          <button className="rounded px-2 py-1 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40" type="button" onClick={() => changeZoom(-0.25)} disabled={zoom <= 0.5} aria-label="Zoom out">-</button>
          <span className="min-w-12 px-1 text-center text-xs font-semibold text-slate-600">{Math.round(zoom * 100)}%</span>
          <button className="rounded px-2 py-1 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40" type="button" onClick={() => changeZoom(0.25)} disabled={zoom >= 2.5} aria-label="Zoom in">+</button>
          <button className="ml-1 rounded border-l border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100" type="button" onClick={resetView}>Fit / Reset</button>
          <button
            className="ml-1 rounded border-l border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:text-slate-400"
            type="button"
            onClick={() => setShowLabels((current) => !current)}
            disabled={compactView}
            title={compactView ? 'Labels are hidden automatically on narrow screens' : 'Show or hide connector labels'}
          >
            {compactView ? 'Labels: Auto hidden' : `Labels: ${showLabels ? 'On' : 'Off'}`}
          </button>
        </div>
      </div>
      {hoveredNode?.path ? (
        <div className="pointer-events-none sticky left-3 top-3 z-20 h-0 w-fit max-w-[calc(100%-1.5rem)]">
          <div className="rounded-md border border-slate-300 bg-white/95 px-3 py-2 font-mono text-xs text-slate-800 shadow-md">{hoveredNode.path}</div>
        </div>
      ) : null}
      <svg
        className="block"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        onClick={() => {
          setSelectedNodeId(null);
          setSelectedConnectorId(null);
        }}
        style={{ width: `${zoom * 100}%`, height: 'auto', marginInline: 'auto', minWidth: 0 }}
      >
        <defs>
          {lanes.map((lane) => (
            <marker id={`${title}-arrow-${lane.id}`} key={lane.id} markerHeight="6" markerWidth="6" orient="auto" refX="5.5" refY="3">
              <path d="M0,0 L6,3 L0,6 Z" fill={lane.color} />
            </marker>
          ))}
          <filter id={`${title}-shadow`} x="-12%" y="-18%" width="124%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.10" />
          </filter>
        </defs>
        <rect x="0" y="0" width={width} height={height} fill="#f8fafc" />

        {lanes.map((lane) => (
          <g key={lane.id}>
            <rect x={lane.x - 18} y="24" width={nodeWidth + 36} height={height - 48} rx="8" fill={lane.tint} stroke={lane.color} opacity="0.72" />
            <text x={lane.x} y="54" className="fill-slate-900 text-[14px] font-semibold">{lane.label}</text>
          </g>
        ))}

        {connectors.map((connector) => (
          <path
            d={connector.path}
            fill="none"
            key={connector.id}
            markerEnd={`url(#${connector.markerId})`}
            stroke={connector.lineColor}
            strokeLinecap="square"
            strokeLinejoin="round"
            onClick={(event) => {
              event.stopPropagation();
              setSelectedConnectorId(connector.id);
              setSelectedNodeId(null);
            }}
            style={{ cursor: 'pointer', opacity: connectorIsDimmed(connector) ? 0.12 : 1, transition: 'opacity 160ms ease', pointerEvents: 'visibleStroke' }}
            strokeWidth={selectedConnectorId === connector.id ? 3.8 : 2.2}
          />
        ))}

        {nodes.map((node) => {
          const position = positions.get(node.id);
          const lane = lanes.find((item) => item.id === node.lane);
          return (
            <g
              key={node.id}
              onPointerDown={(event) => startDrag(event, node)}
              onPointerMove={(event) => moveNode(event, node)}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
              onMouseEnter={() => setHoveredNodeId(node.id)}
              onMouseLeave={() => setHoveredNodeId(null)}
              onClick={(event) => {
                event.stopPropagation();
                setSelectedNodeId(node.id);
                setSelectedConnectorId(null);
              }}
              style={{ cursor: dragging?.id === node.id ? 'grabbing' : 'grab', opacity: (focusedNodeId || selectedConnectorId) && !relatedNodeIds.has(node.id) ? 0.18 : 1, transition: 'opacity 160ms ease', touchAction: 'none' }}
            >
              <title>{node.path || node.detail || node.label}</title>
              <rect x={position.x} y={position.y} width={nodeWidth} height={nodeHeight} rx="7" fill="#ffffff" stroke={lane?.color || '#64748b'} strokeWidth={selectedNodeId === node.id ? 3 : 1.6} filter={`url(#${title}-shadow)`} />
              <rect x={position.x} y={position.y} width="5" height={nodeHeight} rx="3" fill={lane?.color || '#64748b'} />
              <text x={position.x + 16} y={position.y + (compactView ? 34 : 24)} className="fill-slate-950 text-[13px] font-semibold">{wrapLabel(node.label, 24)}</text>
              {!compactView ? <text x={position.x + 16} y={position.y + 44} className="fill-slate-500 text-[10px]">{wrapLabel(node.detail, 30)}</text> : null}
            </g>
          );
        })}

        {labelsVisible ? connectors.filter((connector) => connector.label && connector.showLabel).map((connector) => (
          <g
            key={`${connector.id}-label`}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedConnectorId(connector.id);
              setSelectedNodeId(null);
            }}
            style={{ cursor: 'pointer', opacity: connectorIsDimmed(connector) ? 0.12 : 1, transition: 'opacity 160ms ease' }}
          >
            <rect
              x={connector.labelX}
              y={connector.labelY - 13}
              width={connector.labelWidth}
              height="18"
              rx="5"
              fill="#ffffff"
              stroke={connector.lineColor}
            />
            <text x={connector.labelX + 7} y={connector.labelY} className="text-[10px] font-semibold" fill={connector.lineColor}>
              {connector.labelText}
            </text>
          </g>
        )) : null}
      </svg>
    </div>
  );
}
