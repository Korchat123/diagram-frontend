import { wrapLabel } from './diagramData.js';

export default function SimpleFlowSvg({ title, lanes, nodes, edges, height = 360 }) {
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

  return (
    <div className="overflow-auto rounded-lg border border-slate-200 bg-white">
      <svg className="block min-w-full" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={title}>
        <defs>
          <marker id={`${title}-arrow`} markerHeight="8" markerWidth="8" orient="auto" refX="7" refY="4">
            <path d="M0,0 L8,4 L0,8 Z" fill="#475569" />
          </marker>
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

        {edges.map(([fromId, toId, label]) => {
          const from = positions.get(fromId);
          const to = positions.get(toId);
          if (!from || !to) return null;
          const sameOrBack = to.x <= from.x;
          const startX = sameOrBack ? from.x : from.x + nodeWidth;
          const startY = from.y + nodeHeight / 2;
          const endX = sameOrBack ? to.x + nodeWidth : to.x;
          const endY = to.y + nodeHeight / 2;
          const midX = startX + Math.max(24, (endX - startX) / 2);
          const detourY = startY > 132 ? Math.min(startY, endY) - 46 : Math.max(startY, endY) + 46;
          const path = sameOrBack
            ? `M ${startX} ${startY} C ${startX - 44} ${startY}, ${startX - 44} ${detourY}, ${startX - 88} ${detourY} L ${endX + 88} ${detourY} C ${endX + 44} ${detourY}, ${endX + 44} ${endY}, ${endX} ${endY}`
            : `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;
          const labelText = wrapLabel(label, 22);
          const labelWidth = Math.max(46, labelText.length * 6 + 14);
          const labelX = sameOrBack
            ? (startX + endX - labelWidth) / 2
            : startX + Math.max(12, (endX - startX - labelWidth) / 2);
          const labelY = sameOrBack ? detourY - 7 : (startY + endY) / 2 - 6;

          return (
            <g key={`${fromId}-${toId}`}>
              <path d={path} fill="none" markerEnd={`url(#${title}-arrow)`} stroke="#475569" strokeWidth="2" />
              {label ? (
                <g>
                  <rect x={labelX} y={labelY - 12} width={labelWidth} height="18" rx="5" fill="#ffffff" stroke="#94a3b8" />
                  <text x={labelX + 7} y={labelY} className="fill-slate-800 text-[10px] font-semibold">{labelText}</text>
                </g>
              ) : null}
            </g>
          );
        })}

        {nodes.map((node) => {
          const position = positions.get(node.id);
          const lane = lanes.find((item) => item.id === node.lane);
          return (
            <g key={node.id}>
              <rect x={position.x} y={position.y} width={nodeWidth} height={nodeHeight} rx="7" fill="#ffffff" stroke={lane?.color || '#64748b'} strokeWidth="1.6" filter={`url(#${title}-shadow)`} />
              <rect x={position.x} y={position.y} width="5" height={nodeHeight} rx="3" fill={lane?.color || '#64748b'} />
              <text x={position.x + 16} y={position.y + 24} className="fill-slate-950 text-[13px] font-semibold">{wrapLabel(node.label, 24)}</text>
              <text x={position.x + 16} y={position.y + 44} className="fill-slate-500 text-[10px]">{wrapLabel(node.detail, 30)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
