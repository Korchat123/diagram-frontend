import { wrapLabel } from './diagramData.js';
import { useState } from 'react';

export default function SimpleFlowSvg({ title, lanes, nodes, edges, height = 360 }) {
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const width = Math.max(760, ...lanes.map((lane) => lane.x + 230));
  const nodeWidth = 190;
  const nodeHeight = 58;
  const positions = new Map(nodes.map((node) => [
    node.id,
    {
      x: lanes.find((lane) => lane.id === node.lane)?.x ?? 40,
      y: 86 + node.row * 82,
    },
  ]));
  const edgeRecords = edges.map(([fromId, toId, label], index) => {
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
    const pairGroup = lanePairGroups.get(`${from.x}:${to.x}`) || [edge.index];
    const pairPosition = pairGroup.indexOf(edge.index);
    const trunkOffset = ((pairPosition % 9) - 4) * 4;
    const midX = startX + (endX - startX) / 2 + trunkOffset;
    const detourY = (startY > 132 ? Math.min(startY, endY) - 46 : Math.max(startY, endY) + 46) + trunkOffset;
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
      path,
    };
  }).filter(Boolean);
  const hoveredNode = nodes.find((node) => node.id === hoveredNodeId);
  const relatedNodeIds = new Set([hoveredNodeId]);
  if (hoveredNodeId) {
    connectors.forEach((connector) => {
      if (connector.fromId === hoveredNodeId) relatedNodeIds.add(connector.toId);
      if (connector.toId === hoveredNodeId) relatedNodeIds.add(connector.fromId);
    });
  }

  return (
    <div className="relative overflow-auto rounded-lg border border-slate-200 bg-white">
      {hoveredNode?.path ? (
        <div className="pointer-events-none sticky left-3 top-3 z-20 h-0 w-fit max-w-[calc(100%-1.5rem)]">
          <div className="rounded-md border border-slate-300 bg-white/95 px-3 py-2 font-mono text-xs text-slate-800 shadow-md">{hoveredNode.path}</div>
        </div>
      ) : null}
      <svg className="block min-w-full" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={title}>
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
            strokeWidth="2.2"
            style={{ opacity: hoveredNodeId && connector.fromId !== hoveredNodeId && connector.toId !== hoveredNodeId ? 0.12 : 1, transition: 'opacity 160ms ease' }}
          />
        ))}

        {nodes.map((node) => {
          const position = positions.get(node.id);
          const lane = lanes.find((item) => item.id === node.lane);
          return (
            <g
              key={node.id}
              onMouseEnter={() => setHoveredNodeId(node.id)}
              onMouseLeave={() => setHoveredNodeId(null)}
              style={{ cursor: 'pointer', opacity: hoveredNodeId && !relatedNodeIds.has(node.id) ? 0.18 : 1, transition: 'opacity 160ms ease' }}
            >
              <title>{node.path || node.detail || node.label}</title>
              <rect x={position.x} y={position.y} width={nodeWidth} height={nodeHeight} rx="7" fill="#ffffff" stroke={lane?.color || '#64748b'} strokeWidth="1.6" filter={`url(#${title}-shadow)`} />
              <rect x={position.x} y={position.y} width="5" height={nodeHeight} rx="3" fill={lane?.color || '#64748b'} />
              <text x={position.x + 16} y={position.y + 24} className="fill-slate-950 text-[13px] font-semibold">{wrapLabel(node.label, 24)}</text>
              <text x={position.x + 16} y={position.y + 44} className="fill-slate-500 text-[10px]">{wrapLabel(node.detail, 30)}</text>
            </g>
          );
        })}

        {connectors.filter((connector) => connector.label).map((connector) => (
          <g
            key={`${connector.id}-label`}
            style={{ opacity: hoveredNodeId && connector.fromId !== hoveredNodeId && connector.toId !== hoveredNodeId ? 0.12 : 1, transition: 'opacity 160ms ease' }}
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
        ))}
      </svg>
    </div>
  );
}
