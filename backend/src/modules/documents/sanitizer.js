/**
 * HTML Sanitizer for Document Templates (R20, R21)
 * Strips executable script tags, iframes, objects, forms, and event handlers.
 */
export function sanitizeTemplateHtml(html) {
  if (!html || typeof html != 'string') return '';

  let sanitized = html;

  // 1. Remove script tags and their content
  sanitized = sanitized.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

  // 2. Remove iframe, object, embed, applet, form, meta, link tags
  sanitized = sanitized.replace(/<\/?(?:iframe|object|embed|applet|form|meta|link|base)[^>]*>/gi, '');

  // 3. Remove inline event handlers (e.g. onload=, onclick=, onerror=)
  sanitized = sanitized.replace(/\s+on\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '');

  // 4. Remove javascript: and data: URIs in attributes
  sanitized = sanitized.replace(/(href|src|action)\s*=\s*['"]?\s*(?:javascript|data):[^'">\s]*/gi, '$1="#"');

  return sanitized.trim();
}
