import React from 'react';

type FormatFlags = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};

interface TextSegment {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/**
 * Parses a single line containing inline `**bold**`, `*italic*`, and `__underline__`
 * markers (including nested combinations) into flat formatted segments.
 */
function parseRichLine(
  input: string,
  inherited: FormatFlags = {}
): TextSegment[] {
  const segments: TextSegment[] = [];
  const baseBold = Boolean(inherited.bold);
  const baseItalic = Boolean(inherited.italic);
  const baseUnderline = Boolean(inherited.underline);

  const pushPlain = (text: string) => {
    if (!text) return;
    const last = segments[segments.length - 1];
    if (
      last &&
      last.bold === baseBold &&
      last.italic === baseItalic &&
      last.underline === baseUnderline
    ) {
      last.text += text;
    } else {
      segments.push({
        text,
        bold: baseBold,
        italic: baseItalic,
        underline: baseUnderline,
      });
    }
  };

  let i = 0;
  while (i < input.length) {
    // 1. Bold: **...**
    if (!baseBold && input.startsWith('**', i)) {
      const closeIdx = input.indexOf('**', i + 2);
      if (closeIdx > i + 2) {
        const inner = input.slice(i + 2, closeIdx);
        if (inner.trim().length > 0 && !/^\s|\s$/.test(inner)) {
          segments.push(
            ...parseRichLine(inner, {
              bold: true,
              italic: baseItalic,
              underline: baseUnderline,
            })
          );
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 2. Underline: __...__
    if (!baseUnderline && input.startsWith('__', i)) {
      const closeIdx = input.indexOf('__', i + 2);
      if (closeIdx > i + 2) {
        const inner = input.slice(i + 2, closeIdx);
        if (inner.trim().length > 0 && !/^\s|\s$/.test(inner)) {
          segments.push(
            ...parseRichLine(inner, {
              bold: baseBold,
              italic: baseItalic,
              underline: true,
            })
          );
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 3. Italic: *...* (must not be **)
    if (!baseItalic && input[i] === '*' && input[i + 1] !== '*') {
      let closeIdx = -1;
      for (let j = i + 1; j < input.length; j++) {
        if (input[j] === '*' && input[j + 1] !== '*' && input[j - 1] !== '*') {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx > i + 1) {
        const inner = input.slice(i + 1, closeIdx);
        if (inner.trim().length > 0 && !/^\s|\s$/.test(inner)) {
          segments.push(
            ...parseRichLine(inner, {
              bold: baseBold,
              italic: true,
              underline: baseUnderline,
            })
          );
          i = closeIdx + 1;
          continue;
        }
      }
    }

    pushPlain(input[i]);
    i += 1;
  }

  return segments;
}

/**
 * Renders lightweight rich text (`**bold**`, `*italic*`, `__underline__`, and `\n`)
 * safely as React elements with zero `dangerouslySetInnerHTML`.
 */
export function renderRichText(text: string): React.ReactNode {
  if (!text) return null;
  if (!text.includes('*') && !text.includes('__')) {
    return text;
  }

  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const segments = parseRichLine(line);
    return (
      <React.Fragment key={lineIdx}>
        {lineIdx > 0 && '\n'}
        {segments.map((seg, segIdx) => {
          let node: React.ReactNode = seg.text;
          if (seg.underline) {
            node = (
              <u key="u" className="underline underline-offset-2">
                {node}
              </u>
            );
          }
          if (seg.italic) {
            node = <em key="i">{node}</em>;
          }
          if (seg.bold) {
            node = (
              <strong key="b" className="font-bold">
                {node}
              </strong>
            );
          }
          return <React.Fragment key={segIdx}>{node}</React.Fragment>;
        })}
      </React.Fragment>
    );
  });
}

/**
 * Strips inline formatting markers (`**`, `*`, `__`) to return plain text
 * for search, tooltips, clipboard banners, and Excel/width calculations.
 */
export function stripRichText(text: string): string {
  if (!text) return '';
  if (!text.includes('*') && !text.includes('__')) return text;
  return text
    .split('\n')
    .map((line) =>
      parseRichLine(line)
        .map((seg) => seg.text)
        .join('')
    )
    .join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Converts our rich-text format safely into minimal HTML (`<b>`, `<i>`, `<u>`, `<br>`)
 * for initializing a WYSIWYG `contentEditable` box. All raw text is HTML-escaped first.
 */
export function richTextToHtml(text: string): string {
  if (!text) return '';
  return text
    .split('\n')
    .map((line) =>
      parseRichLine(line)
        .map((seg) => {
          let html = escapeHtml(seg.text);
          if (seg.underline) html = `<u>${html}</u>`;
          if (seg.italic) html = `<i>${html}</i>`;
          if (seg.bold) html = `<b>${html}</b>`;
          return html;
        })
        .join('')
    )
    .join('<br>');
}

function wrapSegmentWithMarkers(
  rawText: string,
  flags: { bold: boolean; italic: boolean; underline: boolean }
): string {
  if (!rawText) return '';
  if (!flags.bold && !flags.italic && !flags.underline) return rawText;

  // Keep leading/trailing whitespace outside formatting markers so boundaries stay clean
  const match = rawText.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return rawText;
  const [, lead, core, trail] = match;
  if (!core) return rawText;

  let out = core;
  if (flags.underline) out = `__${out}__`;
  if (flags.italic) out = `*${out}*`;
  if (flags.bold) out = `**${out}**`;
  return `${lead}${out}${trail}`;
}

/**
 * Serializes a `contentEditable` DOM subtree back into clean inline markers
 * (`**bold**`, `*italic*`, `__underline__`) and `\n` line breaks.
 */
export function htmlElementToRichText(
  root: HTMLElement,
  options?: { singleLine?: boolean; defaultBold?: boolean }
): string {
  const singleLine = Boolean(options?.singleLine);
  const defaultBold = Boolean(options?.defaultBold);

  const lines: TextSegment[][] = [[]];
  const pushNewLine = () => {
    if (singleLine) return;
    lines.push([]);
  };

  const pushSegment = (
    text: string,
    flags: { bold: boolean; italic: boolean; underline: boolean }
  ) => {
    if (!text) return;
    const normalized = text.replace(/\u00A0/g, ' ');
    const parts = singleLine ? [normalized.replace(/\r?\n/g, ' ')] : normalized.split(/\r?\n/);
    parts.forEach((part, idx) => {
      if (idx > 0) pushNewLine();
      if (!part) return;
      const currentLine = lines[lines.length - 1];
      const last = currentLine[currentLine.length - 1];
      if (
        last &&
        last.bold === flags.bold &&
        last.italic === flags.italic &&
        last.underline === flags.underline
      ) {
        last.text += part;
      } else {
        currentLine.push({
          text: part,
          bold: flags.bold,
          italic: flags.italic,
          underline: flags.underline,
        });
      }
    });
  };

  const walk = (
    node: Node,
    flags: { bold: boolean; italic: boolean; underline: boolean }
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushSegment(node.textContent ?? '', flags);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'BR') {
      pushNewLine();
      return;
    }

    const nextFlags = { ...flags };
    if (tag === 'B' || tag === 'STRONG') nextFlags.bold = true;
    if (tag === 'I' || tag === 'EM') nextFlags.italic = true;
    if (tag === 'U') nextFlags.underline = true;

    const style = el.style;
    if (style) {
      const fw = style.fontWeight;
      if (fw === 'bold' || fw === 'bolder' || Number(fw) >= 600) {
        nextFlags.bold = true;
      } else if (fw === 'normal' || (fw && Number(fw) > 0 && Number(fw) < 500)) {
        nextFlags.bold = false;
      }
      if (style.fontStyle === 'italic' || style.fontStyle === 'oblique') {
        nextFlags.italic = true;
      }
      if (
        style.textDecoration?.includes('underline') ||
        style.textDecorationLine?.includes('underline')
      ) {
        nextFlags.underline = true;
      }
    }

    const isBlock = tag === 'DIV' || tag === 'P' || tag === 'LI';
    const currentLine = lines[lines.length - 1];
    if (isBlock && currentLine.length > 0) {
      pushNewLine();
    }

    // Special case: empty <div><br></div> represents a single empty line, not two
    if (
      isBlock &&
      el.childNodes.length === 1 &&
      el.firstChild?.nodeType === Node.ELEMENT_NODE &&
      (el.firstChild as HTMLElement).tagName.toUpperCase() === 'BR'
    ) {
      if (lines[lines.length - 1].length > 0 || lines.length > 1) {
        pushNewLine();
      }
      return;
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], nextFlags);
    }
  };

  for (let i = 0; i < root.childNodes.length; i++) {
    walk(root.childNodes[i], {
      bold: false,
      italic: false,
      underline: false,
    });
  }

  // Trim trailing empty line caused by browser trailing <br>
  while (lines.length > 1 && lines[lines.length - 1].length === 0) {
    lines.pop();
  }

  return lines
    .map((lineSegs) =>
      lineSegs
        .map((seg) =>
          wrapSegmentWithMarkers(seg.text, {
            bold: defaultBold ? false : seg.bold,
            italic: seg.italic,
            underline: seg.underline,
          })
        )
        .join('')
    )
    .join('\n');
}
