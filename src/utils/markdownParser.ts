export interface ParsedSection {
  title: string;
  content: string;
}

export interface ParsedDiagnosis {
  raw: string;
  sections: ParsedSection[];
  extractedCode?: string;
  hasCorrectedCode: boolean;
  isLogicMode: boolean;
}

/** Drop blank lines around a code block without removing indentation. */
function stripSurroundingBlankLines(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') start += 1;
  while (end > start && lines[end - 1].trim() === '') end -= 1;
  return lines.slice(start, end).join('\n');
}

function isFenceDelimiter(line: string): boolean {
  return /^\s*```/.test(line);
}

export function extractPythonCode(markdown: string): string | undefined {
  // 1. Look for explicit ```python, ```python3, or ```py code blocks.
  const pythonMatches = Array.from(markdown.matchAll(/```(?:python\d*|py)\s*\n([\s\S]*?)```/gi));
  if (pythonMatches.length > 0) {
    // Pick the longest python block (which is the full solution, not tiny snippets).
    const sorted = pythonMatches
      .map(m => stripSurroundingBlankLines(m[1]))
      .filter(block => block.length > 0)
      .sort((a, b) => b.length - a.length);
    if (sorted.length > 0) return sorted[0];
  }

  // 2. Fallback to generic code blocks that contain def, import, or return
  const genericMatches = Array.from(markdown.matchAll(/```\s*\n([\s\S]*?)```/g));
  for (const m of genericMatches) {
    const content = stripSurroundingBlankLines(m[1]);
    if (content.includes('def ') || content.includes('import ') || content.includes('return ')) {
      return content;
    }
  }

  return undefined;
}

export function parseAiDiagnosis(rawMarkdown: string, mode: 'complete_answer' | 'logic_suggestion'): ParsedDiagnosis {
  const isLogicMode = mode === 'logic_suggestion';
  const extracted = extractPythonCode(rawMarkdown);

  const lines = rawMarkdown.split('\n');
  const sections: ParsedSection[] = [];
  let currentSection: ParsedSection = { title: 'Overview', content: '' };

  let inFence = false;
  for (const line of lines) {
    if (isFenceDelimiter(line)) {
      inFence = !inFence;
      currentSection.content += line + '\n';
      continue;
    }

    // Python comments and sample headings inside a fence are code, not sections.
    const headingMatch = inFence ? null : line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      if (currentSection.content.trim()) {
        sections.push(currentSection);
      }
      currentSection = {
        title: headingMatch[1].trim(),
        content: ''
      };
    } else {
      currentSection.content += line + '\n';
    }
  }

  if (currentSection.content.trim()) {
    sections.push(currentSection);
  }

  return {
    raw: rawMarkdown,
    sections: sections.length > 0 ? sections : [{ title: 'Diagnosis', content: rawMarkdown }],
    extractedCode: !isLogicMode ? extracted : undefined,
    hasCorrectedCode: !isLogicMode && Boolean(extracted),
    isLogicMode
  };
}
