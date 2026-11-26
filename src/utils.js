export function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text ?? '';
  return div.innerHTML;
}

export async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Failed to load ${path}: ${response.status}`);
  }
  return response.json();
}

export function createSection(title, innerHtml, sectionId = null) {
  const section = document.createElement('div');
  section.className = 'section';
  if (sectionId) section.id = sectionId;
  section.innerHTML = `<h2>${escapeHtml(title)}</h2>${innerHtml}`;
  return section;
}

export function renderFooter(container) {
  const year = new Date().getFullYear();
  container.innerHTML = `
    <div class="footer-meta">
      <span>&copy; ${year} minimal website design inc.</span>
    </div>
  `;
}
