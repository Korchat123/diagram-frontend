const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

export async function convertRepository(repoUrl) {
  const response = await fetch(`${apiBaseUrl}/api/repositories/convert`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repoUrl })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? 'Conversion failed');
  return payload;
}

export async function convertGithubRepos(repoUrls) {
  const response = await fetch(`${apiBaseUrl}/api/diagrams/from-github`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repoUrls })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message ?? payload.error ?? 'GitHub conversion failed');
  return payload;
}

export async function convertFolder(folderPath) {
  const response = await fetch(`${apiBaseUrl}/api/diagrams/from-folder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message ?? payload.error ?? 'Folder conversion failed');
  return payload;
}

export async function convertDiagram(diagram) {
  const response = await fetch(`${apiBaseUrl}/api/diagrams/from-diagram`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diagram })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message ?? payload.error ?? 'Diagram conversion failed');
  return payload;
}

export async function convertMarkdown(markdown) {
  const response = await fetch(`${apiBaseUrl}/api/diagrams/from-content`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ markdown })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message ?? payload.error ?? 'Markdown conversion failed');
  return payload;
}
