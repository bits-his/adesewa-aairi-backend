const ALLOWED_MARKS = new Set(['bold', 'italic', 'underline', 'link']);
const ALLOWED_NODES = new Set([
  'doc',
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'hardBreak',
  'text',
  'image',
]);

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function allowlistedEmbed(url) {
  const parsed = safeHttpUrl(url);
  if (!parsed) return null;
  const parsedUrl = new URL(parsed);
  const host = parsedUrl.hostname.replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = parsedUrl.pathname.split('/').filter(Boolean)[0];
    return id ? `https://www.youtube.com/embed/${id}` : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const fromQuery = parsedUrl.searchParams.get('v');
    const fromPath = parsedUrl.pathname.startsWith('/embed/')
      ? parsedUrl.pathname.split('/')[2]
      : parsedUrl.pathname.startsWith('/shorts/')
        ? parsedUrl.pathname.split('/')[2]
        : '';
    const id = fromQuery || fromPath;
    return id ? `https://www.youtube.com/embed/${id}` : null;
  }
  if (host === 'vimeo.com') {
    const id = parsedUrl.pathname.split('/').filter(Boolean)[0];
    return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (host === 'player.vimeo.com') return parsed;
  return null;
}

function sanitizeMarks(marks) {
  if (!Array.isArray(marks)) return [];
  return marks
    .filter((mark) => mark && ALLOWED_MARKS.has(mark.type))
    .map((mark) => {
      if (mark.type !== 'link') return { type: mark.type };
      const href = safeHttpUrl(mark.attrs?.href);
      return href ? { type: 'link', attrs: { href, target: '_blank', rel: 'noopener noreferrer' } } : null;
    })
    .filter(Boolean);
}

function sanitizeNode(node) {
  if (!node || typeof node !== 'object' || !ALLOWED_NODES.has(node.type)) return null;
  if (node.type === 'text') {
    return { type: 'text', text: String(node.text || '').slice(0, 20000), marks: sanitizeMarks(node.marks) };
  }
  if (node.type === 'heading') {
    const level = [1, 2, 3].includes(Number(node.attrs?.level)) ? Number(node.attrs.level) : 2;
    return { type: 'heading', attrs: { level }, content: sanitizeContent(node.content) };
  }
  if (node.type === 'image') {
    const src = safeHttpUrl(node.attrs?.src);
    if (!src) return null;
    return {
      type: 'image',
      attrs: {
        src,
        alt: String(node.attrs?.alt || '').slice(0, 255),
        title: String(node.attrs?.title || '').slice(0, 255),
      },
    };
  }
  const next = { type: node.type };
  if (node.content) next.content = sanitizeContent(node.content);
  return next;
}

function sanitizeContent(content) {
  if (!Array.isArray(content)) return [];
  return content.map(sanitizeNode).filter(Boolean);
}

function sanitizeBody(bodyJson) {
  const fallback = { type: 'doc', content: [{ type: 'paragraph' }] };
  if (!bodyJson || typeof bodyJson !== 'object') return fallback;
  const content = sanitizeContent(bodyJson.content || bodyJson);
  return { type: 'doc', content: content.length ? content : fallback.content };
}

function marksToHtml(text, marks) {
  let html = escapeHtml(text);
  for (const mark of marks || []) {
    if (mark.type === 'bold') html = `<strong>${html}</strong>`;
    if (mark.type === 'italic') html = `<em>${html}</em>`;
    if (mark.type === 'underline') html = `<u>${html}</u>`;
    if (mark.type === 'link' && mark.attrs?.href) {
      html = `<a href="${escapeHtml(mark.attrs.href)}" rel="noopener noreferrer" target="_blank">${html}</a>`;
    }
  }
  return html;
}

function nodeToHtml(node) {
  if (!node) return '';
  if (node.type === 'text') return marksToHtml(node.text || '', node.marks);
  if (node.type === 'hardBreak') return '<br />';
  if (node.type === 'horizontalRule') return '<hr />';
  if (node.type === 'image') {
    return `<figure><img src="${escapeHtml(node.attrs.src)}" alt="${escapeHtml(node.attrs.alt || '')}" />${
      node.attrs.title ? `<figcaption>${escapeHtml(node.attrs.title)}</figcaption>` : ''
    }</figure>`;
  }
  const inner = (node.content || []).map(nodeToHtml).join('');
  if (node.type === 'paragraph') return `<p>${inner || '<br />'}</p>`;
  if (node.type === 'heading') return `<h${node.attrs.level}>${inner}</h${node.attrs.level}>`;
  if (node.type === 'blockquote') return `<blockquote>${inner}</blockquote>`;
  if (node.type === 'bulletList') return `<ul>${inner}</ul>`;
  if (node.type === 'orderedList') return `<ol>${inner}</ol>`;
  if (node.type === 'listItem') return `<li>${inner}</li>`;
  if (node.type === 'doc') return inner;
  return inner;
}

function bodyToHtml(bodyJson) {
  return nodeToHtml(sanitizeBody(bodyJson));
}

function readingTimeMinutes(html) {
  const text = String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = text ? text.split(' ').length : 0;
  return Math.max(1, Math.ceil(words / 220));
}

function slugify(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 220) || 'item';
}

module.exports = {
  sanitizeBody,
  bodyToHtml,
  readingTimeMinutes,
  slugify,
  allowlistedEmbed,
  safeHttpUrl,
};
