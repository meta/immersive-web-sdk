/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  ComponentSet,
  UIKitMLAst,
  UIKitMLError,
  UIKitMLElementNode,
  UIKitMLNode,
} from '@drawcall/uikitml';
import { collectSourceFiles } from './bundle-feature-gates.js';

/**
 * @drawcall/uikitml on first use: it loads @pmndrs/uikit and zod (hundreds of modules), which would otherwise be
 * part of every dev server's startup.
 */
let uikitml: Promise<typeof import('@drawcall/uikitml')> | undefined;
export function loadUIKitML(): Promise<typeof import('@drawcall/uikitml')> {
  uikitml ??= import('@drawcall/uikitml');
  return uikitml;
}

const BUNDLED_FONT_CHARACTERS = new Set(
  `${Array.from({ length: 95 }, (_, index) =>
    String.fromCodePoint(0x20 + index),
  ).join('')}°ÄÖÜäöüß§`,
);

export interface UIKitMLValidationResult {
  files: string[];
  warnings: string[];
}

function formatParseError(error: UIKitMLError): string {
  const position = error.range?.start;
  return `${error.message}${
    position ? ` at ${position.line}:${position.column}` : ''
  }`;
}

export async function validateUIKitMLSource(
  source: string,
  filePath: string,
): Promise<void> {
  await parseUIKitMLSource(source, filePath);
}

/** `componentSets` given a value other than an empty array. */
const CUSTOM_COMPONENT_SETS = /\bcomponentSets\b\s*(?:[:=](?!\s*\[\s*\])|[,}])/;

/**
 * Whether the app's own source passes `features.spatialUI.componentSets`.
 * Those definitions exist only at runtime, so the build cannot check the tags
 * they add.
 */
async function declaresComponentSets(
  sourceDirectory: string | undefined,
): Promise<boolean> {
  if (!sourceDirectory) {
    return false;
  }
  for (const file of await collectSourceFiles(sourceDirectory)) {
    if (CUSTOM_COMPONENT_SETS.test(await readFile(file, 'utf8'))) {
      return true;
    }
  }
  return false;
}

/** Tags the parser rejected as unknown, from its error list. */
function unknownTags(errors: readonly UIKitMLError[]): string[] {
  return errors.flatMap((error) => {
    const tag =
      error.code === 'unknown-component' &&
      /^Unknown component <(.+)>\.$/.exec(error.message)?.[1];
    return tag ? [tag] : [];
  });
}

/**
 * Stand-in for an app-defined component: accepts any property and children, so
 * the rest of the document is still checked. It is only parsed, never created.
 */
function placeholderDefinition(kit: ComponentSet): ComponentSet[string] {
  return {
    component: Object.values(kit)[0].component,
    schema: {
      safeParse: (data: unknown) => ({ success: true, data }),
    } as unknown as ComponentSet[string]['schema'],
    canHaveChildren: true,
  };
}

function describeElement(element: UIKitMLElementNode | undefined): string {
  if (!element) {
    return '<text>';
  }
  const id = typeof element.props.id === 'string' ? `#${element.props.id}` : '';
  return `<${element.tagName}${id}>`;
}

function collectUnsupportedGlyphs(
  node: UIKitMLNode,
  glyphs: Map<string, string>,
  parent?: UIKitMLElementNode,
): void {
  if (node.kind === 'text') {
    for (const character of node.value) {
      if (/\s/u.test(character) || BUNDLED_FONT_CHARACTERS.has(character)) {
        continue;
      }
      if (!glyphs.has(character)) {
        const position = node.meta.text?.start ?? node.meta.element.start;
        glyphs.set(
          character,
          `${describeElement(parent)} ${position.line + 1}:${position.column + 1}`,
        );
      }
    }
    return;
  }
  if (node.kind === 'element') {
    for (const child of node.children) {
      collectUnsupportedGlyphs(child, glyphs, node);
    }
  }
}

function fontCoverageWarning(
  ast: UIKitMLAst,
  filePath: string,
): string | undefined {
  const glyphs = new Map<string, string>();
  collectUnsupportedGlyphs(ast.root, glyphs);
  if (glyphs.size === 0) {
    return undefined;
  }
  const details = [...glyphs].map(([character, location]) => {
    const codePoint = character.codePointAt(0)!;
    return `${JSON.stringify(character)} (U+${codePoint
      .toString(16)
      .toUpperCase()
      .padStart(4, '0')}) at ${location}`;
  });
  const customFontNote = ast.fontFaces?.length
    ? ' A custom @font-face is declared; confirm that it is applied to these elements and contains these glyphs.'
    : ' Define and apply a custom @font-face containing these glyphs; UIKitML does not automatically fall back to a system font.';
  return `[IWSDK] UIKitML font coverage warning in ${filePath}: the bundled font atlas does not contain ${details.join(', ')}.${customFontNote}`;
}

async function parseUIKitMLSource(
  source: string,
  filePath: string,
  customTags?: Set<string>,
): Promise<UIKitMLAst> {
  const { parse, resolveKitComponentSets } = await loadUIKitML();
  if (/^\s*(?:<!doctype\s+html\b|<html(?:\s|>))/i.test(source)) {
    throw new Error(
      `[IWSDK] Invalid UIKitML ${filePath}: file contains an HTML document instead of UIKitML.`,
    );
  }
  const kit = resolveKitComponentSets('horizon');
  const custom: ComponentSet = {};
  let result = parse(source, { componentSets: kit });
  // An unknown tag hides its children from the parser, so repeat until no new
  // tag appears.
  while (customTags && !result.success) {
    const tags = unknownTags(result.errors).filter((tag) => !(tag in custom));
    if (tags.length === 0) {
      break;
    }
    for (const tag of tags) {
      custom[tag] = placeholderDefinition(kit[0]);
      customTags.add(tag);
    }
    result = parse(source, { componentSets: [...kit, custom] });
  }
  if (!result.success) {
    throw new Error(
      `[IWSDK] Invalid UIKitML ${filePath}:\n${result.errors
        .map(formatParseError)
        .join('\n')}`,
    );
  }
  return result.ast;
}

async function collectUIKitMLFiles(directory: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return collectUIKitMLFiles(entryPath);
      }
      return entry.isFile() && entry.name.endsWith('.uikitml')
        ? [entryPath]
        : [];
    }),
  );
  return files.flat().sort();
}

/**
 * Validate every UIKitML file under `publicDirectory`. When the source under
 * `sourceDirectory` passes `componentSets`, tags outside the built-in kit are
 * reported as warnings instead of errors.
 */
export async function validateUIKitMLDirectory(
  publicDirectory: string,
  sourceDirectory?: string,
): Promise<UIKitMLValidationResult> {
  const files = await collectUIKitMLFiles(publicDirectory);
  const allowCustomTags =
    files.length > 0 && (await declaresComponentSets(sourceDirectory));
  const failures: string[] = [];
  const warnings: string[] = [];
  for (const file of files) {
    const customTags = allowCustomTags ? new Set<string>() : undefined;
    try {
      const ast = await parseUIKitMLSource(
        await readFile(file, 'utf8'),
        file,
        customTags,
      );
      if (customTags?.size) {
        warnings.push(
          `[IWSDK] UIKitML ${file} uses ${[...customTags]
            .map((tag) => `<${tag}>`)
            .join(', ')}, not in the built-in kit. The build cannot check ` +
            `these tags; make sure your spatialUI componentSets define them.`,
        );
      }
      const warning = fontCoverageWarning(ast, file);
      if (warning) {
        warnings.push(warning);
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (failures.length > 0) {
    throw new Error(failures.join('\n\n'));
  }
  return { files, warnings };
}
