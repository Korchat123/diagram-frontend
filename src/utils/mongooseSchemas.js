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
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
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
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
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
  if (/\benum\s*:/i.test(text)) return 'enum';
  const schemaRef = text.match(/\b([A-Za-z_$][\w$]*Schema)\b/);
  if (schemaRef) return toEntityName(schemaRef[1]);
  return text.startsWith('{') ? 'object' : 'value';
}

function inferRelation(value) {
  const text = String(value || '');
  const schemaRef = text.match(/\[\s*([A-Za-z_$][\w$]*Schema)\s*\]|\btype\s*:\s*([A-Za-z_$][\w$]*Schema)\b/);
  if (schemaRef) return toEntityName(schemaRef[1] || schemaRef[2]);
  return text.match(/\bref\s*:\s*['"`]([^'"`]+)['"`]/)?.[1] || '';
}

function fieldFromProperty(property) {
  const normalized = property.replace(/^(?:p|paragraph)\s+/gm, '').trim();
  const match = normalized.match(/^['"]?([A-Za-z_$][\w$-]*)['"]?\s*:\s*([\s\S]+)$/);
  if (!match) return null;
  return {
    name: match[1],
    type: inferFieldType(match[2]),
    relation: inferRelation(match[2]),
    required: /\brequired\s*:\s*true\b/i.test(match[2]),
    key: /^(?:_id|id)$/i.test(match[1]) || /\bprimaryKey\s*:\s*true\b/i.test(match[2]),
    unique: /\bunique\s*:\s*true\b/i.test(match[2]),
    many: /^\s*\[/.test(match[2]) || /\btype\s*:\s*\[/.test(match[2]),
    relationKind: /\bref\s*:/i.test(match[2]) ? 'ref' : 'embedded',
  };
}

function maskStringsAndComments(text) {
  let result = '';
  let quote = '';
  let lineComment = false;
  let blockComment = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (lineComment) {
      lineComment = char !== '\n';
      result += char === '\n' ? '\n' : ' ';
    } else if (blockComment) {
      if (char === '*' && next === '/') {
        result += '  ';
        index += 1;
        blockComment = false;
      } else {
        result += char === '\n' ? '\n' : ' ';
      }
    } else if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      result += char === '\n' ? '\n' : ' ';
    } else if (char === '/' && next === '/') {
      result += '  ';
      index += 1;
      lineComment = true;
    } else if (char === '/' && next === '*') {
      result += '  ';
      index += 1;
      blockComment = true;
    } else if (char === '"' || char === "'" || char === '`') {
      quote = char;
      result += ' ';
    } else {
      result += char;
    }
  }
  return result;
}

export function parseMongooseSchemas(source) {
  const text = String(source || '').replace(/^(?:p|paragraph)\s+/gm, '');
  const schemas = [];
  const documents = text.split(/^file\s+[^\n]*$/gm);
  for (const document of documents) {
    const codeMask = maskStringsAndComments(document);
    const schemaPattern = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*new\s+(?:mongoose\.)?Schema\s*\(/g;
    let match;
    while ((match = schemaPattern.exec(codeMask))) {
      const variableName = match[1];
      const body = extractBalancedObject(document, match.index);
      if (!body) continue;
      const afterSchema = document.slice(match.index, match.index + 10000);
      const modelMatches = [...afterSchema.matchAll(/mongoose\.model\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*([A-Za-z_$][\w$]*)/g)]
        .filter((candidate) => codeMask.slice(match.index + candidate.index, match.index + candidate.index + 14).includes('mongoose.model'));
      const modelName = modelMatches.find((candidate) => candidate[2] === variableName)?.[1];
      schemas.push({
        id: variableName,
        name: modelName || toEntityName(variableName),
        variableName,
        registeredModel: Boolean(modelName),
        fields: splitTopLevelProperties(body).map(fieldFromProperty).filter(Boolean),
      });
    }
  }
  return [...new Map(schemas.map((schema) => [schema.variableName, schema])).values()];
}

export { toEntityName };
