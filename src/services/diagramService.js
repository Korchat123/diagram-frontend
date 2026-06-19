import { convertDiagram, convertFolder, convertGithubRepos, convertMarkdown, convertRepository } from './api.js';

function isGitHubRepoUrl(value) {
  try {
    const url = new URL(value);
    const parts = url.pathname.split('/').filter(Boolean);
    return url.hostname === 'github.com' && parts.length >= 2;
  } catch {
    return false;
  }
}

function normalizeDiagramResponse(payload, repoUrl) {
  const files = Array.isArray(payload?.files)
    ? payload.files.map((file) => (typeof file === 'string' ? file : file.path)).filter(Boolean)
    : [];
  const entries = Array.isArray(payload?.entries) ? payload.entries : [];
  const repositories = Array.isArray(payload?.repositories) ? payload.repositories : [];

  if (Array.isArray(payload?.diagrams)) {
    return [{
      title: payload.repository || payload.folderPath || repoUrl || 'Repository diagrams',
      content: String(payload.mdmap || payload.diagrams.map((diagram) => diagram.mdmap || diagram.content || '').join('\n')),
      mdmap: payload.mdmap || '',
      diagramText: payload.diagram || '',
      html: payload.html || '',
      css: payload.css || '',
      markdown: payload.markdown || '',
      files,
      entries,
      repositories,
      sourceType: payload.sourceType || '',
      outputFolder: payload.outputFolder || '',
      outputFiles: payload.outputFiles || null,
      sourceFacts: payload.sourceFacts || null,
      typedDiagrams: payload.diagrams.map((diagram, index) => ({
        id: diagram.id || diagram.type || `diagram-${index + 1}`,
        type: diagram.type || diagram.id || '',
        title: diagram.title || diagram.file || `Diagram ${index + 1}`,
        content: String(diagram.content || diagram.mdmap || diagram.diagram || ''),
        mdmap: diagram.mdmap || diagram.content || '',
        diagramText: diagram.diagram || diagram.content || '',
        html: diagram.html || '',
        css: diagram.css || '',
        markdown: diagram.markdown || '',
        files: Array.isArray(diagram.files) ? diagram.files : [],
      })).filter((diagram) => diagram.content.trim().length > 0),
    }].filter((diagram) => diagram.content.trim().length > 0 || diagram.typedDiagrams.length > 0);
  }

  if (typeof payload?.mdmap === 'string') {
    return [{
      title: payload.repository || payload.folderPath || repoUrl,
      content: payload.mdmap,
      mdmap: payload.mdmap,
      diagramText: payload.diagram || '',
      files,
      html: payload.html || '',
      css: payload.css || '',
      markdown: payload.markdown || '',
      entries,
      repositories,
      sourceType: payload.sourceType || '',
      outputFolder: payload.outputFolder || '',
      outputFiles: payload.outputFiles || null,
      sourceFacts: payload.sourceFacts || null,
    }];
  }

  if (typeof payload?.diagram === 'string') {
    return [{ title: payload.title || payload.file || 'Repository diagram', content: payload.diagram, diagramText: payload.diagram }];
  }

  if (typeof payload === 'string') {
    return [{ title: 'Repository diagram', content: payload }];
  }

  return [];
}

function looksLikeDiagramText(value) {
  const input = value.trim();
  if (input.startsWith('mdmap/1') || input.startsWith('[')) return true;
  if (/^[^\n]+?\s*(?:->|=>)\s*[^\n]+/m.test(input)) return true;
  return /(?:^|\n)\s*(?:\|--|\|__|\+--|`--)\s+/m.test(input);
}

function looksLikeMarkdownText(value) {
  const input = value.trim();
  return input.includes('\n') || input.startsWith('#') || input.startsWith('- ') || input.startsWith('* ');
}

export async function requestRepoDiagrams(repoUrl) {
  const inputs = Array.isArray(repoUrl)
    ? repoUrl.map((value) => String(value || '').trim()).filter(Boolean)
    : [String(repoUrl || '').trim()].filter(Boolean);

  if (inputs.length === 0) {
    throw new Error('Enter a GitHub repository URL, local folder, Markdown, or diagram text.');
  }

  const input = inputs[0];
  const allGithubUrls = inputs.every(isGitHubRepoUrl);
  const payload = inputs.length > 1 && allGithubUrls
    ? await convertGithubRepos(inputs)
    : looksLikeDiagramText(input)
    ? await convertDiagram(input)
    : isGitHubRepoUrl(input)
      ? await convertRepository(input)
      : looksLikeMarkdownText(input)
        ? await convertMarkdown(input)
        : await convertFolder(input);
  const diagrams = normalizeDiagramResponse(payload, input);

  if (diagrams.length === 0) {
    throw new Error('The backend response did not include any diagram content.');
  }

  return {
    diagrams,
    entries: Array.isArray(payload.entries) ? payload.entries : [],
    files: Array.isArray(payload.files) ? payload.files : [],
    repositories: Array.isArray(payload.repositories) ? payload.repositories : [],
    outputFolder: payload.outputFolder
  };
}
