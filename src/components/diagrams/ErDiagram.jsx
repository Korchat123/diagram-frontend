import { allPaths, baseName, pathDetail, pickPaths, uniqueBy, wrapLabel } from './diagramData.js';
import { useState } from 'react';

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

function toEntityName(value) {
  const cleaned = String(value || '')
    .replace(/Schema$/i, '')
    .replace(/[^A-Za-z0-9]+(.)/g, (_, char) => char.toUpperCase());
  return cleaned ? `${cleaned[0].toUpperCase()}${cleaned.slice(1)}` : 'Entity';
}

function extractBalancedObject(text, startIndex) {
  const openIndex = text.indexOf('{', startIndex);
  if (openIndex === -1) return '';

  let depth = 0;
  let quote = '';
  let escaped = false;

  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === quote) {
        quote = '';
      }
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      continue;
    }

    if (char === '{') depth += 1;
    if (char === '}') depth -= 1;
    if (depth === 0) return text.slice(openIndex + 1, index);
  }

  return '';
}

function splitTopLevelProperties(body) {
  const properties = [];
  let depth = 0;
  let quote = '';
  let escaped = false;
  let start = 0;

  for (let index = 0; index <= body.length; index += 1) {
    const char = body[index] || ',';
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === quote) {
        quote = '';
      }
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      continue;
    }

    if (char === '{' || char === '[' || char === '(') depth += 1;
    if (char === '}' || char === ']' || char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      const chunk = body.slice(start, index).trim();
      if (chunk) properties.push(chunk);
      start = index + 1;
    }
  }

  return properties;
}

function fieldFromProperty(property) {
  const match = property.match(/^['"]?([A-Za-z_$][\w$-]*)['"]?\s*:\s*([\s\S]+)$/);
  if (!match) return null;

  const [, name, value] = match;
  return {
    name,
    type: inferFieldType(value),
    relation: inferRelation(value),
    required: /\brequired\s*:\s*true\b/i.test(value),
  };
}

function inferFieldType(value) {
  const text = String(value || '').replace(/\s+/g, ' ');
  const arraySchema = text.match(/^\[\s*([A-Za-z_$][\w$]*Schema)\s*\]/);
  if (arraySchema) return `${toEntityName(arraySchema[1])}[]`;

  const arrayType = text.match(/^\[\s*(String|Number|Boolean|Date|ObjectId)\s*\]/i);
  if (arrayType) return `${arrayType[1]}[]`;

  const explicitType = text.match(/\btype\s*:\s*(?:mongoose\.Schema\.Types\.)?(String|Number|Boolean|Date|ObjectId|Mixed|Array)\b/i);
  if (explicitType) return explicitType[1];

  const directType = text.match(/^(?:mongoose\.Schema\.Types\.)?(String|Number|Boolean|Date|ObjectId|Mixed|Array)\b/i);
  if (directType) return directType[1];

  const enumType = text.match(/\benum\s*:/i);
  if (enumType) return 'enum';

  const schemaRef = text.match(/\b([A-Za-z_$][\w$]*Schema)\b/);
  if (schemaRef) return toEntityName(schemaRef[1]);

  return text.startsWith('{') ? 'object' : 'value';
}

function inferRelation(value) {
  const text = String(value || '');
  const schemaRef = text.match(/\[\s*([A-Za-z_$][\w$]*Schema)\s*\]|\btype\s*:\s*([A-Za-z_$][\w$]*Schema)\b/);
  if (schemaRef) return toEntityName(schemaRef[1] || schemaRef[2]);

  const modelRef = text.match(/\bref\s*:\s*['"`]([^'"`]+)['"`]/);
  if (modelRef) return modelRef[1];

  return '';
}

function parseMongooseSchemas(text) {
  const schemas = [];
  const schemaPattern = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*new\s+(?:mongoose\.)?Schema\s*\(/g;
  let match;

  while ((match = schemaPattern.exec(text))) {
    const variableName = match[1];
    const body = extractBalancedObject(text, match.index);
    if (!body) continue;

    const afterSchema = text.slice(match.index, match.index + 2500);
    const modelMatch = afterSchema.match(/mongoose\.model\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*([A-Za-z_$][\w$]*)/);
    const modelName = modelMatch && modelMatch[2] === variableName ? modelMatch[1] : '';
    const fields = splitTopLevelProperties(body).map(fieldFromProperty).filter(Boolean);

    schemas.push({
      id: variableName,
      name: modelName || toEntityName(variableName),
      variableName,
      fields: fields.slice(0, 8),
    });
  }

  return uniqueBy(schemas, (schema) => schema.variableName);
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
  return entity.fields.length
    ? entity.fields
    : [{ name: 'fields', type: 'not included in diagram text' }];
}

export default function ErDiagram({ diagram, parsed, activeView }) {
  const [hoveredEntityId, setHoveredEntityId] = useState(null);
  const paths = allPaths(diagram, parsed);
  const modelPaths = pickPaths(paths, [/(^|\/)(models?|schemas?|entities|domain|modules?)(\/|$)/i, /\/modules\/[^/]+\/[A-Z][A-Za-z0-9]+\.js$/i, /\.(model|schema|entity)\.[cm]?[jt]sx?$/i], 6);
  const fallback = pickPaths(paths, [/\.[cm]?[jt]sx?$/i, /\.json$/i, /\.md$/i], 5);
  const parsedSchemas = parseMongooseSchemas(diagramSourceText(diagram, parsed, activeView));
  const entities = parsedSchemas.length ? parsedSchemas : buildFallbackEntities(modelPaths, fallback);

  const cardWidth = 250;
  const cardGap = 72;
  const rowHeight = 23;
  const rowGap = 96;
  const cardsPerRow = 3;
  const modelPathByName = new Map((diagram.sourceFacts?.models || []).map((model) => [String(model.name).toLowerCase(), model.path]));
  const entityCards = entities.slice(0, 9).map((entity, index) => {
    const rows = entityRows(entity);
    const row = Math.floor(index / cardsPerRow);
    return {
      ...entity,
      x: 36 + (index % cardsPerRow) * (cardWidth + cardGap),
      y: 104 + row * (180 + rowGap),
      height: Math.max(112, 58 + rows.length * rowHeight),
      rows,
      sourcePath: entity.path || modelPathByName.get(String(entity.name).toLowerCase()) || entity.id,
    };
  });
  const rowCount = Math.max(1, Math.ceil(entityCards.length / cardsPerRow));
  const width = 36 + cardsPerRow * cardWidth + (cardsPerRow - 1) * cardGap + 36;
  const height = 140 + rowCount * (180 + rowGap);
  const relations = entityCards.flatMap((entity) => (
    entity.rows
      .filter((field) => field.relation)
      .map((field) => {
        const target = entityCards.find((candidate) => (
          candidate.name.toLowerCase() === field.relation.toLowerCase()
          || toEntityName(candidate.variableName).toLowerCase() === field.relation.toLowerCase()
        ));
        return target ? { from: entity, to: target, label: field.name } : null;
      })
      .filter(Boolean)
  ));
  const relationshipLayouts = relations.map((relation, index) => {
    const sameRow = Math.abs(relation.from.y - relation.to.y) < 20;
    const forward = relation.to.x > relation.from.x;
    const startX = sameRow ? (forward ? relation.from.x + cardWidth : relation.from.x) : relation.from.x + cardWidth / 2;
    const startY = sameRow ? relation.from.y + relation.from.height / 2 : relation.from.y + relation.from.height;
    const endX = sameRow ? (forward ? relation.to.x : relation.to.x + cardWidth) : relation.to.x + cardWidth / 2;
    const endY = sameRow ? relation.to.y + relation.to.height / 2 : relation.to.y;
    const midX = sameRow ? (startX + endX) / 2 : startX;
    const midY = sameRow ? startY : Math.max(startY + 42, (startY + endY) / 2);
    const labelText = wrapLabel(relation.label, 18);
    const labelWidth = Math.max(46, labelText.length * 6 + 14);
    return {
      id: `${relation.from.id}-${relation.to.id}-${relation.label}-${index}`,
      fromId: relation.from.id,
      toId: relation.to.id,
      path: sameRow
        ? `M ${startX} ${startY} H ${midX} V ${endY} H ${endX}`
        : `M ${startX} ${startY} V ${midY} H ${endX} V ${endY}`,
      labelText,
      labelWidth,
      labelX: sameRow ? (forward ? startX + 10 : startX - labelWidth - 10) : startX + 8,
      labelY: sameRow ? startY - 8 : startY + 20,
    };
  });
  const hoveredEntity = entityCards.find((entity) => entity.id === hoveredEntityId);
  const relatedEntityIds = new Set([hoveredEntityId]);
  if (hoveredEntityId) {
    relationshipLayouts.forEach((relationship) => {
      if (relationship.fromId === hoveredEntityId) relatedEntityIds.add(relationship.toId);
      if (relationship.toId === hoveredEntityId) relatedEntityIds.add(relationship.fromId);
    });
  }

  return (
    <div className="relative overflow-auto rounded-lg border border-slate-200 bg-white">
      {hoveredEntity?.sourcePath ? (
        <div className="pointer-events-none sticky left-3 top-3 z-20 h-0 w-fit max-w-[calc(100%-1.5rem)]">
          <div className="rounded-md border border-slate-300 bg-white/95 px-3 py-2 font-mono text-xs text-slate-800 shadow-md">{hoveredEntity.sourcePath}</div>
        </div>
      ) : null}
      <svg className="block min-w-full" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="er-diagram">
        <defs>
          <marker id="er-arrow" markerHeight="8" markerWidth="8" orient="auto" refX="7" refY="4">
            <path d="M0,0 L8,4 L0,8 Z" fill="#0284c7" />
          </marker>
          <filter id="er-shadow" x="-10%" y="-14%" width="120%" height="132%">
            <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.10" />
          </filter>
        </defs>
        <rect x="0" y="0" width={width} height={height} fill="#f8fafc" />
        <text x="36" y="42" className="fill-slate-950 text-[18px] font-semibold">Entity relationships</text>
        <text x="36" y="66" className="fill-slate-500 text-[12px]">
          {parsedSchemas.length ? 'Parsed from backend Mongoose schemas' : 'Schema files detected; field source was not included'}
        </text>

        {relationshipLayouts.map((relationship) => (
          <path
            key={relationship.id}
            d={relationship.path}
            fill="none"
            markerEnd="url(#er-arrow)"
            stroke="#0284c7"
            strokeLinecap="square"
            strokeLinejoin="round"
            strokeWidth="2.2"
            style={{ opacity: hoveredEntityId && relationship.fromId !== hoveredEntityId && relationship.toId !== hoveredEntityId ? 0.12 : 1, transition: 'opacity 160ms ease' }}
          />
        ))}

        {entityCards.map((entity) => (
          <g
            key={entity.id}
            onMouseEnter={() => setHoveredEntityId(entity.id)}
            onMouseLeave={() => setHoveredEntityId(null)}
            style={{ cursor: 'pointer', opacity: hoveredEntityId && !relatedEntityIds.has(entity.id) ? 0.18 : 1, transition: 'opacity 160ms ease' }}
          >
            <title>{entity.sourcePath}</title>
            <rect x={entity.x} y={entity.y} width={cardWidth} height={entity.height} rx="8" fill="#ffffff" stroke="#0284c7" strokeWidth="1.6" filter="url(#er-shadow)" />
            <rect x={entity.x} y={entity.y} width={cardWidth} height="38" rx="8" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.6" />
            <text x={entity.x + 14} y={entity.y + 24} className="fill-slate-950 text-[13px] font-semibold">{wrapLabel(entity.name, 24)}</text>
            {entity.rows.map((field, rowIndex) => (
              <g key={`${entity.id}-${field.name}`}>
                <line x1={entity.x} x2={entity.x + cardWidth} y1={entity.y + 48 + rowIndex * rowHeight} y2={entity.y + 48 + rowIndex * rowHeight} stroke="#e2e8f0" />
                <text x={entity.x + 14} y={entity.y + 63 + rowIndex * rowHeight} className="fill-slate-800 text-[11px] font-medium">{wrapLabel(`${field.required ? '* ' : ''}${field.name}`, 20)}</text>
                <text x={entity.x + 134} y={entity.y + 63 + rowIndex * rowHeight} className="fill-slate-500 text-[10px]">{wrapLabel(field.type, 14)}</text>
              </g>
            ))}
          </g>
        ))}

        {relationshipLayouts.map((relationship) => (
          <g
            key={`${relationship.id}-label`}
            style={{ opacity: hoveredEntityId && relationship.fromId !== hoveredEntityId && relationship.toId !== hoveredEntityId ? 0.12 : 1, transition: 'opacity 160ms ease' }}
          >
            <rect x={relationship.labelX} y={relationship.labelY - 13} width={relationship.labelWidth} height="18" rx="5" fill="#ffffff" stroke="#0284c7" />
            <text x={relationship.labelX + 7} y={relationship.labelY} className="text-[10px] font-semibold" fill="#0284c7">{relationship.labelText}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
