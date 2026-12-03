export function parseFilename(contentDisposition, fallback = 'pipeline.csv') {
  if (!contentDisposition || typeof contentDisposition !== 'string') {
    return fallback;
  }

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(contentDisposition);
  if (utf8Match && utf8Match[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim());
      if (decoded) return decoded;
    } catch {
      /* fall through to standard filename parameter */
    }
  }

  const quotedMatch = /filename\s*=\s*"([^"]+)"/i.exec(contentDisposition);
  if (quotedMatch && quotedMatch[1].trim()) {
    return quotedMatch[1].trim();
  }

  const unquotedMatch = /filename\s*=\s*([^;\r\n]+)/i.exec(contentDisposition);
  if (unquotedMatch && unquotedMatch[1].trim()) {
    return unquotedMatch[1].trim().replace(/^["']|["']$/g, '');
  }

  return fallback;
}

export function saveBlob(blob, filename = 'pipeline.csv') {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}