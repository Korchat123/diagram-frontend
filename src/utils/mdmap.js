function createSection(kind, title, body, index) {
  return {
    id: `${kind}-${index}`,
    kind,
    title: title || '(untitled)',
    body: body || '',
    items: [],
  };
}

function createDocument(path, index) {
  return {
    id: `document-${index}`,
    path: path || '(unknown)',
    blocks: [],
  };
}

function splitTitleAndBody(value) {
  const [title, ...bodyParts] = value.split('|');
  return {
    title: title.trim(),
    body: bodyParts.join('|').trim(),
  };
}

export function parseMdmap(content) {
  const lines = String(content || '').split(/\r?\n/);
  const sections = [];
  const documents = [];
  let fileName = '';
  let currentSection = null;
  let currentDocument = null;

  function ensureDocument() {
    if (!currentDocument) {
      currentDocument = createDocument(fileName || '(inline)', documents.length);
      documents.push(currentDocument);
    }
    return currentDocument;
  }

  function pushBlock(block) {
    ensureDocument().blocks.push(block);
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line || line === 'mdmap/1') {
      continue;
    }

    if (line.startsWith('file ')) {
      fileName = line.slice(5).trim();
      currentDocument = createDocument(fileName, documents.length);
      documents.push(currentDocument);
      currentSection = null;
      continue;
    }

    if (/^h[1-6]\s/.test(line)) {
      const kind = line.slice(0, 2);
      const { title, body } = splitTitleAndBody(line.slice(3));
      currentSection = createSection(kind, title, body, sections.length);
      sections.push(currentSection);
      pushBlock({ kind: 'heading', level: Number(kind[1]), text: title, body });
      continue;
    }

    if (line.startsWith('p ')) {
      const text = line.slice(2).trim();
      if (!currentSection) {
        currentSection = createSection('p', 'Notes', '', sections.length);
        sections.push(currentSection);
      }
      currentSection.body = currentSection.body ? `${currentSection.body} ${text}` : text;
      pushBlock({ kind: 'paragraph', text });
      continue;
    }

    if (line.startsWith('list ')) {
      const text = line.slice(5).replace(/^[-*]\s*/, '').trim();
      if (!currentSection) {
        currentSection = createSection('list', 'Items', '', sections.length);
        sections.push(currentSection);
      }
      currentSection.items.push({
        id: `${currentSection.id}-item-${currentSection.items.length}`,
        text,
      });
      pushBlock({ kind: 'list', text });
      continue;
    }

    const firstSpace = line.indexOf(' ');
    pushBlock({
      kind: firstSpace === -1 ? 'text' : line.slice(0, firstSpace),
      text: firstSpace === -1 ? line : line.slice(firstSpace + 1),
    });
  }

  return { fileName, sections, documents };
}
