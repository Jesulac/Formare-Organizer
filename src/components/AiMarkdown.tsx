import React from 'react';

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderInline(text: string, key: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push(
        <strong key={`${key}-b-${index}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else {
      nodes.push(
        <code
          key={`${key}-c-${index}`}
          className="px-1.5 py-0.5 rounded-md bg-white/10 text-[0.9em] font-mono text-zinc-100"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
    index += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const isSeparatorRow = (line: string): boolean =>
  /^\s*\|?[\s:\-|]+\|?\s*$/.test(line) && line.includes('-');

export const AiMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = String(content || '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Markdown table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      isSeparatorRow(lines[i + 1])
    ) {
      const header = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`table-${i}`} className="overflow-x-auto my-1 rounded-xl border border-white/10">
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="bg-white/[0.06]">
                {header.map((cell, cIndex) => (
                  <th
                    key={`th-${cIndex}`}
                    className="px-3 py-2 font-semibold text-zinc-100 whitespace-nowrap"
                  >
                    {renderInline(cell, `th-${cIndex}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIndex) => (
                <tr
                  key={`tr-${rIndex}`}
                  className={rIndex % 2 === 0 ? 'bg-white/[0.02]' : ''}
                >
                  {row.map((cell, cIndex) => (
                    <td
                      key={`td-${rIndex}-${cIndex}`}
                      className="px-3 py-2 text-zinc-300 whitespace-nowrap border-t border-white/[0.06]"
                    >
                      {renderInline(cell, `td-${rIndex}-${cIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      blocks.push(
        <div
          key={`h-${i}`}
          className={`font-bold text-white ${
            level <= 2 ? 'text-base' : 'text-sm'
          } mt-1`}
        >
          {renderInline(text, `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 text-zinc-200">
          {items.map((item, itemIndex) => (
            <li key={`li-${itemIndex}`}>{renderInline(item, `li-${itemIndex}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 text-zinc-200">
          {items.map((item, itemIndex) => (
            <li key={`oli-${itemIndex}`}>{renderInline(item, `oli-${itemIndex}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-zinc-200 leading-relaxed">
        {renderInline(line, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2.5">{blocks}</div>;
};
