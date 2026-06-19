import { allPaths, baseName, pathDetail, pickPaths, wrapLabel } from './diagramData.js';
import { useEffect, useRef, useState } from 'react';
import { parseMongooseSchemas, toEntityName } from '../../utils/mongooseSchemas.js';

const routeMargin = 14;
const entityPalette = [
  { border: '#2563eb', header: '#dbeafe', text: '#1e3a8a' },
  { border: '#059669', header: '#d1fae5', text: '#064e3b' },
  { border: '#7c3aed', header: '#ede9fe', text: '#4c1d95' },
  { border: '#d97706', header: '#fef3c7', text: '#78350f' },
  { border: '#e11d48', header: '#ffe4e6', text: '#881337' },
  { border: '#0891b2', header: '#cffafe', text: '#164e63' },
  { border: '#ea580c', header: '#ffedd5', text: '#7c2d12' },
  { border: '#c026d3', header: '#fae8ff', text: '#701a75' },
];

function centerOf(entity) {
  return { x: entity.x + 125, y: entity.y + entity.height / 2 };
}

function relationPorts(from, to, fromFieldY, toFieldY) {
  const start = centerOf(from);
  const end = centerOf(to);
  const direction = end.x >= start.x ? 1 : -1;
  const sameColumn = Math.abs(end.x - start.x) < 1;
  return {
    start: { x: from.x + (direction > 0 ? 250 : 0), y: fromFieldY },
    startOutside: { x: from.x + (direction > 0 ? 250 + routeMargin : -routeMargin), y: fromFieldY },
    endOutside: { x: to.x + (sameColumn || direction < 0 ? 250 + routeMargin : -routeMargin), y: toFieldY },
    end: { x: to.x + (sameColumn || direction < 0 ? 250 : 0), y: toFieldY },
  };
}

function pointInside(point, obstacle) {
  return point.x > obstacle.left && point.x < obstacle.right && point.y > obstacle.top && point.y < obstacle.bottom;
}

function clearSegment(a, b, obstacles) {
  return obstacles.every((obstacle) => {
    if (a.y === b.y) {
      return !(a.y > obstacle.top && a.y < obstacle.bottom
        && Math.max(Math.min(a.x, b.x), obstacle.left) < Math.min(Math.max(a.x, b.x), obstacle.right));
    }
    return !(a.x > obstacle.left && a.x < obstacle.right
      && Math.max(Math.min(a.y, b.y), obstacle.top) < Math.min(Math.max(a.y, b.y), obstacle.bottom));
  });
}

function routeRelationship(from, to, entities, width, height, fromFieldY, toFieldY) {
  const ports = relationPorts(from, to, fromFieldY, toFieldY);
  const obstacles = entities.map((entity) => ({
    left: entity.x - routeMargin,
    right: entity.x + 250 + routeMargin,
    top: entity.y - routeMargin,
    bottom: entity.y + entity.height + routeMargin,
  }));
  const xValues = [...new Set([
    8, width - 8, ports.startOutside.x, ports.endOutside.x,
    ...obstacles.flatMap((item) => [item.left, item.right]),
  ])].sort((a, b) => a - b);
  const yValues = [...new Set([
    82, height - 8, ports.startOutside.y, ports.endOutside.y,
    ...obstacles.flatMap((item) => [item.top, item.bottom]),
  ])].sort((a, b) => a - b);
  const nodes = [];
  const byPosition = new Map();
  for (const y of yValues) {
    for (const x of xValues) {
      const point = { x, y };
      if (obstacles.some((obstacle) => pointInside(point, obstacle))) continue;
      const index = nodes.push(point) - 1;
      byPosition.set(`${x}:${y}`, index);
    }
  }
  const edges = nodes.map(() => []);
  for (const y of yValues) {
    let previous = null;
    for (const x of xValues) {
      const current = byPosition.get(`${x}:${y}`);
      if (current == null) continue;
      if (previous != null && clearSegment(nodes[previous], nodes[current], obstacles)) {
        const distance = Math.abs(nodes[current].x - nodes[previous].x);
        edges[previous].push([current, distance]);
        edges[current].push([previous, distance]);
      }
      previous = current;
    }
  }
  for (const x of xValues) {
    let previous = null;
    for (const y of yValues) {
      const current = byPosition.get(`${x}:${y}`);
      if (current == null) continue;
      if (previous != null && clearSegment(nodes[previous], nodes[current], obstacles)) {
        const distance = Math.abs(nodes[current].y - nodes[previous].y);
        edges[previous].push([current, distance]);
        edges[current].push([previous, distance]);
      }
      previous = current;
    }
  }
  const startIndex = byPosition.get(`${ports.startOutside.x}:${ports.startOutside.y}`);
  const endIndex = byPosition.get(`${ports.endOutside.x}:${ports.endOutside.y}`);
  const distances = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const pending = new Set(nodes.map((_, index) => index));
  distances[startIndex] = 0;
  while (pending.size) {
    let current = -1;
    for (const candidate of pending) {
      if (current === -1 || distances[candidate] < distances[current]) current = candidate;
    }
    if (current === -1 || distances[current] === Infinity || current === endIndex) break;
    pending.delete(current);
    for (const [next, cost] of edges[current]) {
      const nextDistance = distances[current] + cost;
      if (nextDistance < distances[next]) {
        distances[next] = nextDistance;
        previous[next] = current;
      }
    }
  }
  const routed = [];
  for (let current = endIndex; current != null && current !== -1; current = previous[current]) {
    routed.unshift(nodes[current]);
    if (current === startIndex) break;
  }
  const middle = routed[0] === nodes[startIndex] ? routed : [ports.startOutside, ports.endOutside];
  return [ports.start, ...middle, ports.end].filter((point, index, points) => (
    index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y
  ));
}

function pointsToPath(points) {
  return points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
}

function labelPosition(points) {
  const segments = points.slice(1).map((point, index) => ({
    a: points[index],
    b: point,
    length: Math.abs(point.x - points[index].x) + Math.abs(point.y - points[index].y),
  }));
  const segment = segments.sort((a, b) => b.length - a.length)[0];
  return { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 };
}

function relationshipAwareOrder(entities) {
  const byName = new Map(entities.map((entity) => [String(entity.name).toLowerCase(), entity]));
  const adjacency = new Map(entities.map((entity) => [entity.id, new Set()]));
  for (const entity of entities) {
    for (const field of entity.fields || []) {
      if (!field.relation) continue;
      const target = byName.get(String(field.relation).toLowerCase());
      if (!target || target.id === entity.id) continue;
      adjacency.get(entity.id).add(target.id);
      adjacency.get(target.id).add(entity.id);
    }
  }

  const ordered = [];
  const visited = new Set();
  while (visited.size < entities.length) {
    const root = entities
      .filter((entity) => !visited.has(entity.id))
      .sort((left, right) => adjacency.get(right.id).size - adjacency.get(left.id).size)[0];
    const queue = [root];
    visited.add(root.id);
    while (queue.length) {
      const current = queue.shift();
      ordered.push(current);
      const neighbors = [...adjacency.get(current.id)]
        .map((id) => entities.find((entity) => entity.id === id))
        .filter((entity) => entity && !visited.has(entity.id))
        .sort((left, right) => adjacency.get(right.id).size - adjacency.get(left.id).size);
      for (const neighbor of neighbors) {
        visited.add(neighbor.id);
        queue.push(neighbor);
      }
    }
  }
  return ordered;
}

function blockToText(block) {
  return [block.kind, block.text, block.body].filter(Boolean).join(' ');
}

function diagramSourceText(diagram, parsed, activeView) {
  return [
    diagram.content,
    diagram.mdmap,
    diagram.diagramText,
    diagram.markdown,
    ...(activeView?.documents || []).flatMap((document) => [
      `file ${document.path}`,
      ...document.blocks.map(blockToText),
    ]),
    ...parsed.documents.flatMap((document) => [
      `file ${document.path}`,
      ...document.blocks.map(blockToText),
    ]),
  ].filter(Boolean).join('\n');
}

function buildFallbackEntities(modelPaths, fallback) {
  const paths = modelPaths.length ? modelPaths : fallback.slice(0, 3);
  return paths.map((path) => ({
    id: path,
    name: baseName(path).replace(/\.[cm]?[jt]sx?$/i, ''),
    variableName: baseName(path),
    fields: [
      { name: 'schema', type: 'detected file' },
      { name: 'source', type: pathDetail(path) },
    ],
  }));
}

function entityRows(entity) {
  const fields = entity.registeredModel && !entity.fields.some((field) => field.key)
    ? [{ name: '_id', type: 'ObjectId', key: true, implicit: true }, ...entity.fields]
    : entity.fields;
  return fields.length
    ? fields
    : [{ name: 'fields', type: 'not included in diagram text' }];
}

function fieldRowY(entity, fieldName) {
  const rowIndex = entity.rows.findIndex((field) => field.name === fieldName);
  if (rowIndex >= 0) return entity.y + 59.5 + rowIndex * 23;
  const keyIndex = entity.rows.findIndex((field) => field.key || /^(?:_id|id)$/i.test(field.name));
  if (keyIndex >= 0) return entity.y + 59.5 + keyIndex * 23;
  return entity.y + 59.5;
}

function relationshipCardinality(field, reverseField) {
  if (field.many && reverseField?.many) return { from: 'M', to: 'M' };
  if (field.many) return { from: '1', to: 'M' };
  if (reverseField?.many) return { from: 'M', to: '1' };
  if (field.relationKind === 'ref' && !field.unique) return { from: 'M', to: '1' };
  return { from: '1', to: '1' };
}

function endpointLabelPosition(point, neighbor) {
  const distance = 13;
  const dx = Math.sign(neighbor.x - point.x);
  const dy = Math.sign(neighbor.y - point.y);
  return {
    x: point.x + dx * distance - (dx < 0 ? 7 : 0),
    y: point.y + dy * distance - (dy === 0 ? 5 : 0),
  };
}

export default function ErDiagram({ diagram, parsed, activeView }) {
  const [hoveredEntityId, setHoveredEntityId] = useState(null);
  const [selectedEntityId, setSelectedEntityId] = useState(null);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState(null);
  const [positions, setPositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(1200);
  const containerRef = useRef(null);
  const compactView = containerWidth < 640;
  const paths = allPaths(diagram, parsed);
  const modelPaths = pickPaths(paths, [/(^|\/)(models?|schemas?|entities|domain|modules?)(\/|$)/i, /\/modules\/[^/]+\/[A-Z][A-Za-z0-9]+\.js$/i, /\.(model|schema|entity)\.[cm]?[jt]sx?$/i], 6);
  const fallback = pickPaths(paths, [/\.[cm]?[jt]sx?$/i, /\.json$/i, /\.md$/i], 5);
  const parsedSchemas = parseMongooseSchemas(diagramSourceText(diagram, parsed, activeView));
  const entities = parsedSchemas.length ? parsedSchemas : buildFallbackEntities(modelPaths, fallback);
  const orderedEntities = relationshipAwareOrder(entities);

  const cardWidth = 250;
  const cardGap = 72;
  const rowHeight = 23;
  const rowGap = 96;
  const cardsPerRow = compactView ? 1 : containerWidth < 1000 ? 2 : 3;
  const modelPathByName = new Map((diagram.sourceFacts?.models || []).map((model) => [String(model.name).toLowerCase(), model.path]));
  const preliminaryCards = orderedEntities.map((entity, index) => {
    const rows = entityRows(entity);
    return {
      ...entity,
      x: 36 + (index % cardsPerRow) * (cardWidth + cardGap),
      height: Math.max(112, 58 + rows.length * rowHeight),
      rows,
      color: entityPalette[index % entityPalette.length],
      sourcePath: entity.path || modelPathByName.get(String(entity.name).toLowerCase()) || entity.id,
    };
  });
  const rowCount = Math.max(1, Math.ceil(preliminaryCards.length / cardsPerRow));
  const rowHeights = Array.from({ length: rowCount }, (_, row) => Math.max(
    112,
    ...preliminaryCards.slice(row * cardsPerRow, (row + 1) * cardsPerRow).map((entity) => entity.height),
  ));
  const rowOffsets = rowHeights.map((_, row) => 104 + rowHeights.slice(0, row).reduce((sum, value) => sum + value + rowGap, 0));
  const entityCards = preliminaryCards.map((entity, index) => ({
    ...entity,
    x: positions[entity.id]?.x ?? entity.x,
    y: positions[entity.id]?.y ?? rowOffsets[Math.floor(index / cardsPerRow)],
  }));
  const width = 36 + cardsPerRow * cardWidth + (cardsPerRow - 1) * cardGap + 36;
  const height = 140 + rowHeights.reduce((sum, value) => sum + value, 0) + (rowCount - 1) * rowGap;
  const relations = entityCards.flatMap((entity) => (
    entity.rows
      .filter((field) => field.relation)
      .map((field) => {
        const target = entityCards.find((candidate) => (
          candidate.name.toLowerCase() === field.relation.toLowerCase()
          || toEntityName(candidate.variableName).toLowerCase() === field.relation.toLowerCase()
        ));
        if (!target) return null;
        const reverseField = target.rows.find((candidate) => candidate.relation && (
          candidate.relation.toLowerCase() === entity.name.toLowerCase()
          || toEntityName(entity.variableName).toLowerCase() === candidate.relation.toLowerCase()
        ));
        const targetField = reverseField || target.rows.find((candidate) => candidate.key) || target.rows[0];
        return {
          from: entity,
          to: target,
          field,
          targetField,
          cardinality: relationshipCardinality(field, reverseField),
          label: field.name,
        };
      })
      .filter(Boolean)
  ));
  const relationshipLayouts = relations.map((relation, index) => {
    const points = routeRelationship(
      relation.from,
      relation.to,
      entityCards,
      width,
      height,
      fieldRowY(relation.from, relation.field.name),
      fieldRowY(relation.to, relation.targetField.name),
    );
    const labelPoint = labelPosition(points);
    const fromCardinalityPosition = endpointLabelPosition(points[0], points[1]);
    const toCardinalityPosition = endpointLabelPosition(points.at(-1), points.at(-2));
    const labelText = wrapLabel(relation.label, 18);
    const labelWidth = Math.max(46, labelText.length * 6 + 14);
    return {
      id: `${relation.from.id}-${relation.to.id}-${relation.label}-${index}`,
      fromId: relation.from.id,
      toId: relation.to.id,
      path: pointsToPath(points),
      labelText,
      labelWidth,
      color: relation.from.color.border,
      fromCardinality: relation.cardinality.from,
      toCardinality: relation.cardinality.to,
      fromCardinalityPosition,
      toCardinalityPosition,
      labelX: labelPoint.x - labelWidth / 2,
      labelY: labelPoint.y - 8,
    };
  });

  function pointerPosition(event) {
    const svg = event.currentTarget.ownerSVGElement;
    const bounds = svg.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * width / bounds.width,
      y: (event.clientY - bounds.top) * height / bounds.height,
    };
  }

  function startDrag(event, entity) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const pointer = pointerPosition(event);
    setDragging({ id: entity.id, offsetX: pointer.x - entity.x, offsetY: pointer.y - entity.y });
  }

  function moveEntity(event, entity) {
    if (dragging?.id !== entity.id) return;
    const pointer = pointerPosition(event);
    const candidate = {
      x: Math.max(8, Math.min(width - cardWidth - 8, pointer.x - dragging.offsetX)),
      y: Math.max(84, Math.min(height - entity.height - 8, pointer.y - dragging.offsetY)),
    };
    const overlaps = entityCards.some((other) => other.id !== entity.id
      && candidate.x < other.x + cardWidth + 10
      && candidate.x + cardWidth + 10 > other.x
      && candidate.y < other.y + other.height + 10
      && candidate.y + entity.height + 10 > other.y);
    if (!overlaps) setPositions((current) => ({ ...current, [entity.id]: candidate }));
  }

  function resetLayout() {
    setPositions({});
    setDragging(null);
    setHoveredEntityId(null);
    setSelectedEntityId(null);
    setSelectedRelationshipId(null);
    setZoom(1);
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

  useEffect(() => {
    setPositions({});
    setDragging(null);
  }, [cardsPerRow]);
  const hoveredEntity = entityCards.find((entity) => entity.id === hoveredEntityId);
  const selectedRelationship = relationshipLayouts.find((relationship) => relationship.id === selectedRelationshipId);
  const focusedEntityId = hoveredEntityId || selectedEntityId;
  const relatedEntityIds = new Set(selectedRelationship ? [selectedRelationship.fromId, selectedRelationship.toId] : [focusedEntityId]);
  if (focusedEntityId && !selectedRelationship) {
    relationshipLayouts.forEach((relationship) => {
      if (relationship.fromId === focusedEntityId) relatedEntityIds.add(relationship.toId);
      if (relationship.toId === focusedEntityId) relatedEntityIds.add(relationship.fromId);
    });
  }
  function relationshipIsDimmed(relationship) {
    if (selectedRelationshipId) return relationship.id !== selectedRelationshipId;
    return Boolean(focusedEntityId && relationship.fromId !== focusedEntityId && relationship.toId !== focusedEntityId);
  }

  return (
    <div className="relative overflow-auto rounded-lg border border-slate-200 bg-white" ref={containerRef}>
      <div className="sticky right-3 top-3 z-30 ml-auto flex h-0 w-fit max-w-[calc(100%-1.5rem)] -translate-x-3 items-start">
        <div className="flex flex-wrap items-center justify-end rounded-md border border-slate-300 bg-white p-1 shadow-sm" aria-label="ER diagram view controls">
          <button className="rounded px-2 py-1 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40" type="button" onClick={() => changeZoom(-0.25)} disabled={zoom <= 0.5} aria-label="Zoom out">-</button>
          <span className="min-w-12 px-1 text-center text-xs font-semibold text-slate-600">{Math.round(zoom * 100)}%</span>
          <button className="rounded px-2 py-1 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40" type="button" onClick={() => changeZoom(0.25)} disabled={zoom >= 2.5} aria-label="Zoom in">+</button>
          <button className="ml-1 rounded border-l border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100" type="button" onClick={resetLayout}>Fit / Reset</button>
        </div>
      </div>
      {hoveredEntity?.sourcePath ? (
        <div className="pointer-events-none sticky left-3 top-3 z-20 h-0 w-fit max-w-[calc(100%-1.5rem)]">
          <div className="rounded-md border border-slate-300 bg-white/95 px-3 py-2 font-mono text-xs text-slate-800 shadow-md">{hoveredEntity.sourcePath}</div>
        </div>
      ) : null}
      <svg
        className="block"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="er-diagram"
        onClick={() => {
          setSelectedEntityId(null);
          setSelectedRelationshipId(null);
        }}
        style={{ width: `${zoom * 100}%`, height: 'auto', marginInline: 'auto', minWidth: 0 }}
      >
        <defs>
          <filter id="er-shadow" x="-10%" y="-14%" width="120%" height="132%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.10" />
          </filter>
        </defs>
        <rect x="0" y="0" width={width} height={height} fill="#f8fafc" />
        <text x="36" y="42" className="fill-slate-950 text-[18px] font-semibold">Entity relationships</text>
        <text x="36" y="66" className="fill-slate-500 text-[12px]">
          {parsedSchemas.length ? 'Parsed from backend Mongoose schemas - drag entities to rearrange' : 'Schema files detected; field source was not included'}
        </text>

        {relationshipLayouts.map((relationship) => (
          <path
            key={relationship.id}
            d={relationship.path}
            fill="none"
            stroke={relationship.color}
            strokeLinecap="square"
            strokeLinejoin="round"
            strokeWidth={selectedRelationshipId === relationship.id ? 3.8 : 2.2}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedRelationshipId(relationship.id);
              setSelectedEntityId(null);
            }}
            style={{ cursor: 'pointer', opacity: relationshipIsDimmed(relationship) ? 0.12 : 1, transition: 'opacity 160ms ease', pointerEvents: 'visibleStroke' }}
          />
        ))}

        {entityCards.map((entity) => (
          <g
            key={entity.id}
            onPointerDown={(event) => startDrag(event, entity)}
            onPointerMove={(event) => moveEntity(event, entity)}
            onPointerUp={() => setDragging(null)}
            onPointerCancel={() => setDragging(null)}
            onMouseEnter={() => setHoveredEntityId(entity.id)}
            onMouseLeave={() => setHoveredEntityId(null)}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedEntityId(entity.id);
              setSelectedRelationshipId(null);
            }}
            style={{ cursor: dragging?.id === entity.id ? 'grabbing' : 'grab', opacity: (focusedEntityId || selectedRelationshipId) && !relatedEntityIds.has(entity.id) ? 0.18 : 1, transition: 'opacity 160ms ease', touchAction: 'none' }}
          >
            <title>{entity.sourcePath}</title>
            <rect x={entity.x} y={entity.y} width={cardWidth} height={entity.height} rx="8" fill="#ffffff" stroke={entity.color.border} strokeWidth={selectedEntityId === entity.id ? 3.2 : 1.8} filter="url(#er-shadow)" />
            <rect x={entity.x} y={entity.y} width={cardWidth} height="38" rx="8" fill={entity.color.header} stroke={entity.color.border} strokeWidth="1.8" />
            <text x={entity.x + 14} y={entity.y + 24} className="text-[13px] font-semibold" fill={entity.color.text}>{wrapLabel(entity.name, 24)}</text>
            {entity.rows.map((field, rowIndex) => (
              <g key={`${entity.id}-${field.name}`}>
                <line x1={entity.x} x2={entity.x + cardWidth} y1={entity.y + 48 + rowIndex * rowHeight} y2={entity.y + 48 + rowIndex * rowHeight} stroke="#e2e8f0" />
                <text x={entity.x + 14} y={entity.y + 63 + rowIndex * rowHeight} className="fill-slate-800 text-[11px] font-medium">{wrapLabel(`${field.key ? 'PK ' : ''}${field.required ? '* ' : ''}${field.name}`, 20)}</text>
                {!compactView ? <text x={entity.x + 134} y={entity.y + 63 + rowIndex * rowHeight} className="fill-slate-500 text-[10px]">{wrapLabel(field.type, 14)}</text> : null}
              </g>
            ))}
          </g>
        ))}

        {relationshipLayouts.map((relationship) => (
          <g
            key={`${relationship.id}-label`}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedRelationshipId(relationship.id);
              setSelectedEntityId(null);
            }}
            style={{ cursor: 'pointer', opacity: relationshipIsDimmed(relationship) ? 0.12 : 1, transition: 'opacity 160ms ease' }}
          >
            <rect x={relationship.labelX} y={relationship.labelY - 13} width={relationship.labelWidth} height="18" rx="5" fill="#ffffff" stroke={relationship.color} />
            <text x={relationship.labelX + 7} y={relationship.labelY} className="text-[10px] font-semibold" fill={relationship.color}>{relationship.labelText}</text>
          </g>
        ))}

        {relationshipLayouts.map((relationship) => (
          <g
            key={`${relationship.id}-cardinality`}
            fill={relationship.color}
            className="text-[11px] font-bold"
            onClick={(event) => {
              event.stopPropagation();
              setSelectedRelationshipId(relationship.id);
              setSelectedEntityId(null);
            }}
            style={{ cursor: 'pointer', opacity: relationshipIsDimmed(relationship) ? 0.12 : 1, transition: 'opacity 160ms ease' }}
          >
            <text x={relationship.fromCardinalityPosition.x} y={relationship.fromCardinalityPosition.y}>{relationship.fromCardinality}</text>
            <text x={relationship.toCardinalityPosition.x} y={relationship.toCardinalityPosition.y}>{relationship.toCardinality}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
