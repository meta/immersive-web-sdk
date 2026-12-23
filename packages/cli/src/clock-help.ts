/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdk clock` help. The text is clock-help.txt (Part 1 is `iwsdk clock --help`, Part 2 `--help-all`); it is the
 * source of truth for the agent-time CLI contract (CLI-HELP) and is inlined at build. Edit the wording there, never
 * here: this module only cuts it into sections and renders the markdown as plain terminal text (code blocks
 * verbatim, `**` and backtick markers stripped from prose, tables aligned).
 */
import clockHelpText from './clock-help.txt?raw';

export const CLOCK_HELP_MARKDOWN: string = clockHelpText;

export const CLOCK_COMMANDS = ['status', 'advance', 'cancel'] as const;
export type ClockCommand = (typeof CLOCK_COMMANDS)[number];

interface Section {
  /** The `## ` heading, or null for the text before the first heading. */
  title: string | null;
  lines: string[];
}

function splitParts(markdown: string): { part1: string[]; part2: string[] } {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const part1Start = lines.findIndex((line) => line.startsWith('# Part 1'));
  const part2Start = lines.findIndex((line) => line.startsWith('# Part 2'));
  if (part1Start < 0 || part2Start < part1Start) {
    throw new Error('clock-help.txt must have "# Part 1" and "# Part 2"');
  }
  const part1 = lines.slice(part1Start + 1, part2Start);
  // The `---` rule before Part 2 separates the parts in the markdown only.
  while (part1.length > 0 && /^(---)?\s*$/.test(part1[part1.length - 1])) {
    part1.pop();
  }
  return { part1, part2: lines.slice(part2Start + 1) };
}

function splitSections(lines: string[]): Section[] {
  const sections: Section[] = [{ title: null, lines: [] }];
  for (const line of lines) {
    if (line.startsWith('## ')) {
      sections.push({ title: line.slice(3).trim(), lines: [line] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }
  return sections.map((section) => ({
    ...section,
    lines: trimBlankLines(section.lines),
  }));
}

function trimBlankLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') {
    start++;
  }
  while (end > start && lines[end - 1].trim() === '') {
    end--;
  }
  return lines.slice(start, end);
}

function stripInline(text: string): string {
  // A marker left unpaired here opened on the line before (a code span wrapped across lines).
  return text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`|\*\*/g, '');
}

function renderTable(rows: string[]): string[] {
  const cells = rows
    .filter((row) => !/^\|(\s*:?-+:?\s*\|)+\s*$/.test(row))
    .map((row) =>
      row
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => stripInline(cell.trim())),
    );
  const widths = cells[0].map((_, column) =>
    Math.max(...cells.map((row) => (row[column] ?? '').length)),
  );
  return cells.map((row) =>
    row
      .map((cell, column) =>
        column === row.length - 1 ? cell : cell.padEnd(widths[column]),
      )
      .join('  ')
      .trimEnd(),
  );
}

/** Markdown to terminal text: fenced code verbatim (fences dropped), headings and prose without markers, tables aligned. */
export function renderClockHelpMarkdown(lines: string[]): string[] {
  const output: string[] = [];
  let inCode = false;
  let table: string[] = [];
  const flushTable = () => {
    if (table.length > 0) {
      output.push(...renderTable(table));
      table = [];
    }
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      flushTable();
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      output.push(line);
      continue;
    }
    if (line.startsWith('|')) {
      table.push(line);
      continue;
    }
    flushTable();
    output.push(stripInline(line.startsWith('## ') ? line.slice(3) : line));
  }
  flushTable();
  return output;
}

function getParts() {
  const { part1, part2 } = splitParts(CLOCK_HELP_MARKDOWN);
  return { part1: splitSections(part1), part2: splitSections(part2) };
}

function findSection(sections: Section[], titlePrefix: string): Section {
  const section = sections.find((entry) =>
    entry.title?.startsWith(titlePrefix),
  );
  if (!section) {
    throw new Error(`clock-help.txt has no "## ${titlePrefix}" section`);
  }
  return section;
}

/** The paragraphs of a section that start with a bold lead line (`**A hang.**`), up to the next one. */
function findBoldBlock(section: Section, leadPrefix: string): string[] {
  const start = section.lines.findIndex((line) => line.startsWith(leadPrefix));
  if (start < 0) {
    throw new Error(`clock-help.txt has no "${leadPrefix}" paragraph`);
  }
  let end = start + 1;
  while (end < section.lines.length && !section.lines[end].startsWith('**')) {
    end++;
  }
  return trimBlankLines(section.lines.slice(start, end));
}

function joinBlocks(blocks: string[][]): string[] {
  return blocks
    .filter((block) => block.length > 0)
    .flatMap((block, index) => (index === 0 ? block : ['', ...block]));
}

/** `iwsdk clock --help`: Part 1. */
export function buildClockHelp(): string[] {
  const { part1 } = getParts();
  return renderClockHelpMarkdown(
    joinBlocks(part1.map((section) => section.lines)),
  );
}

/** `iwsdk clock --help-all`: Part 2. */
export function buildClockHelpAll(): string[] {
  const { part2 } = getParts();
  return renderClockHelpMarkdown(
    joinBlocks(part2.map((section) => section.lines)),
  );
}

/** A command's line from Part 2's "Commands in full" block and its summary line from Part 1's usage block. */
function usageLines(command: ClockCommand): string[] {
  const { part1, part2 } = getParts();
  const commands = findSection(part2, 'Commands in full').lines;
  const usage = commands.findIndex((line) =>
    line.startsWith(`iwsdk clock ${command} `),
  );
  const summary = part1[0].lines.find((line) =>
    line.startsWith(`  ${command} `),
  );
  if (usage < 0 || summary == null) {
    throw new Error(`clock-help.txt does not list "iwsdk clock ${command}"`);
  }
  // A wrapped usage continues on indented lines.
  const continued: string[] = [];
  for (
    let index = usage + 1;
    index < commands.length && /^\s{4,}\S/.test(commands[index]);
    index++
  ) {
    continued.push(commands[index]);
  }
  return [`Usage: ${commands[usage]}`, ...continued, summary];
}

/**
 * `iwsdk clock <command> --help`: the command's Part 1 section plus the Part 2 sections it names.
 */
export function buildClockCommandHelp(command: string): string[] {
  const { part1, part2 } = getParts();
  switch (command) {
    case 'advance':
      return renderClockHelpMarkdown(
        joinBlocks([
          part1[0].lines,
          findSection(part1, 'iwsdk clock advance').lines,
          findSection(part1, 'Conditions').lines,
          findSection(part1, 'The report (').lines,
          findSection(part1, 'Inputs').lines,
          findSection(part2, 'Commands in full').lines,
          findSection(part2, 'Conditions in full').lines,
          findSection(part2, 'The report, every field').lines,
        ]),
      );
    case 'status': {
      const commands = findSection(part2, 'Commands in full');
      return renderClockHelpMarkdown(
        joinBlocks([
          usageLines('status'),
          findBoldBlock(commands, '**`clock status --raw`:**'),
          findBoldBlock(commands, '**Glossary.**'),
        ]),
      );
    }
    case 'cancel':
      return renderClockHelpMarkdown(
        joinBlocks([
          usageLines('cancel'),
          findBoldBlock(findSection(part2, 'Commands in full'), '**A hang.**'),
        ]),
      );
    default:
      return [
        `Unknown clock command "${command}". Commands: ${CLOCK_COMMANDS.join(', ')}.`,
        '',
        ...buildClockHelp(),
      ];
  }
}
