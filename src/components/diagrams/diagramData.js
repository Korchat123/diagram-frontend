export function normalizePath(value) {
  return String(value || '').replaceAll('\\', '/');
}

export function allPaths(diagram, parsed) {
  return [
    ...(Array.isArray(diagram.entries) ? diagram.entries.map((entry) => entry.path) : []),
    ...(Array.isArray(diagram.files) ? diagram.files : []),
    ...parsed.documents.map((document) => document.path),
    ...(Array.isArray(diagram.typedDiagrams) ? diagram.typedDiagrams.flatMap((typed) => typed.files || []) : []),
  ].map(normalizePath).filter(Boolean);
}

export function allText(diagram, parsed, activeView) {
  return [
    diagram.content,
    diagram.mdmap,
    diagram.diagramText,
    diagram.markdown,
    ...(activeView?.documents || []).flatMap((document) => [
      document.path,
      ...document.blocks.map((block) => [block.kind, block.text, block.body].filter(Boolean).join(' ')),
    ]),
    ...parsed.documents.flatMap((document) => [
      document.path,
      ...document.blocks.map((block) => [block.kind, block.text, block.body].filter(Boolean).join(' ')),
    ]),
  ].filter(Boolean).join('\n');
}

export function repoLabel(diagram) {
  if (diagram.repository) return String(diagram.repository);
  if (Array.isArray(diagram.repositories) && diagram.repositories.length > 0) {
    return diagram.repositories.map((repository) => repository.repository || repository.repoUrl).filter(Boolean).join(' + ');
  }
  return diagram.title || 'Repository';
}

export function hasPath(paths, patterns) {
  return paths.some((path) => patterns.some((pattern) => pattern.test(path)));
}

export function limitItems(items, count) {
  return items.filter(Boolean).slice(0, count);
}

export function wrapLabel(value, maxChars = 26) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 3).trim()}...`;
}

export function baseName(path) {
  const parts = normalizePath(path).split('/').filter(Boolean);
  return parts.at(-1) || path;
}

export function firstSegment(path) {
  return normalizePath(path).split('/').filter(Boolean)[0] || path;
}

export function repoScopedParts(path) {
  const parts = normalizePath(path).split('/').filter(Boolean);
  if (parts.length >= 3 && /^[A-Za-z0-9_.-]+$/.test(parts[0]) && /^[A-Za-z0-9_.-]+$/.test(parts[1])) {
    return {
      owner: parts[0],
      repo: parts[1],
      inner: parts.slice(2),
      root: `${parts[0]}/${parts[1]}`,
    };
  }
  return {
    owner: '',
    repo: parts[0] || path,
    inner: parts.slice(1),
    root: parts[0] || path,
  };
}

export function repoArea(path) {
  const scoped = repoScopedParts(path);
  return scoped.repo || scoped.root;
}

export function innerPath(path) {
  return repoScopedParts(path).inner.join('/');
}

export function pathDetail(path) {
  const scoped = repoScopedParts(path);
  const inner = scoped.inner.slice(0, -1).join('/');
  if (inner) return `${scoped.repo}/${inner}`;
  return scoped.repo || 'root';
}

export function uniqueBy(items, getKey) {
  const seen = new Set();
  return items.filter((item) => {
    const key = getKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function pathMatches(path, patterns) {
  return patterns.some((pattern) => pattern.test(path));
}

export function pickPaths(paths, patterns, count = 4) {
  return uniqueBy(paths.filter((path) => pathMatches(path, patterns)), (path) => path).slice(0, count);
}

export function makePathNodes(paths, lane, startRow = 0) {
  return paths.map((path, index) => ({
    id: `${lane}-${index}`,
    lane,
    row: startRow + index,
    label: baseName(path),
    detail: pathDetail(path),
    path,
  }));
}

export function explicitEdgesFromText(text) {
  const edges = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    if (!/(?:->|=>)/.test(rawLine)) continue;
    const parts = rawLine
      .split(/\s*(?:->|=>)\s*/)
      .map((part) => part.replace(/^\s*(?:[-*]|\d+[.)]|list|p|h[1-6])\s+/i, '').trim())
      .filter(Boolean);
    for (let index = 0; index < parts.length - 1; index += 1) {
      edges.push([parts[index], parts[index + 1], 'flow']);
    }
  }
  return edges;
}

export function typedDiagramContent(diagram, type) {
  const typed = Array.isArray(diagram.typedDiagrams)
    ? diagram.typedDiagrams.find((item) => item.type === type || item.id === type)
    : null;
  return [typed?.content, typed?.mdmap, typed?.diagramText, typed?.markdown].filter(Boolean).join('\n');
}

export function getFolderTree(paths) {
  const root = { name: 'root', children: new Map(), kind: 'dir', depth: 0 };

  for (const path of paths) {
    const parts = normalizePath(path).split('/').filter(Boolean);
    let current = root;
    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1;
      if (!current.children.has(part)) {
        current.children.set(part, {
          name: part,
          children: new Map(),
          kind: isLast && /\.[a-z0-9]+$/i.test(part) ? 'file' : 'dir',
          depth: current.depth + 1,
        });
      }
      current = current.children.get(part);
    });
  }

  return root;
}
