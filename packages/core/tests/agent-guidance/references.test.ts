/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The hand-written references agents read instead of digging through node_modules must match the code they describe.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  htmlComponentSet,
  parse,
  resolveKitComponentSets,
} from '@drawcall/uikitml';
import {
  SCENE_DOCUMENT_JSON_SCHEMA,
  validateSceneDocument,
} from '@iwsdk/scene-composition';
import { describe, expect, it } from 'vitest';
import { PhysicsState } from '../../src/physics/physicsBody.js';
import { PhysicsShapeType } from '../../src/physics/physicsShape.js';

const skills = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../agent-guidance/claude/.claude/skills',
);
const read = (relative: string) =>
  readFileSync(path.join(skills, relative), 'utf8');
const blocks = (text: string, language: string) =>
  [
    ...text.matchAll(
      new RegExp('```' + language + '\\n([\\s\\S]*?)\\n```', 'gu'),
    ),
  ].map((match) => match[1]);
const defs = (SCENE_DOCUMENT_JSON_SCHEMA as any).$defs;

describe('iwsdk-dev/references/scene-json.md', () => {
  const doc = read('iwsdk-dev/references/scene-json.md');

  it('its examples are valid scene JSON', () => {
    const [document, node] = blocks(doc, 'json').map((json) =>
      JSON.parse(json),
    );
    expect(
      validateSceneDocument({ ...document, nodes: [node] }).issues,
    ).toEqual([]);
  });

  it('lists every allowed value of the enums it names', () => {
    const enums = [
      defs.node.properties.framingRole.enum,
      defs.environment.properties.toneMapping.enum,
      defs.environment.properties.shadowMapType.enum,
      defs.playerSpaceParent.properties.target.enum,
      defs.nodeContent.oneOf.map(
        (entry: { $ref: string }) =>
          defs[entry.$ref.split('/').pop()!].properties.type.const,
      ),
      Object.values(PhysicsState),
      Object.values(PhysicsShapeType),
    ];
    for (const values of enums) {
      for (const value of values) {
        expect(doc, String(value)).toContain(`\`${value}\``);
      }
    }
  });
});

describe('iwsdk-ui/references/panel-recipe.md', () => {
  const doc = read('iwsdk-ui/references/panel-recipe.md');
  const shape = (() => {
    let schema: any = htmlComponentSet.div.schema;
    for (let i = 0; i < 5 && !schema.shape; i++) {
      schema =
        schema._def?.getter?.() ?? schema._zod?.def?.getter?.() ?? schema;
    }
    return typeof schema.shape === 'function' ? schema.shape() : schema.shape;
  })();
  const camel = (name: string) =>
    name.replace(/-([a-z0-9])/gu, (_, letter) => letter.toUpperCase());

  it('its UIKitML parses with the Horizon kit', () => {
    const [source] = blocks(doc, 'html');
    const result = parse(source, {
      componentSets: resolveKitComponentSets('horizon'),
    } as any);
    expect(result.success ? [] : result.errors).toEqual([]);
  });

  it('lists only supported style properties, and the unsupported shorthands are unsupported', () => {
    const section = doc.slice(doc.indexOf('## UIKitML style properties'));
    const [supported, unsupported] = section.split('Not supported');
    const names = (text: string) =>
      [...text.matchAll(/`([a-z][a-z-]*)`/gu)]
        .map((match) => match[1])
        .filter(
          (name) => !['flex', 'none', 'relative', 'absolute'].includes(name),
        );
    for (const name of names(supported)) {
      expect(shape, name).toHaveProperty(camel(name));
    }
    for (const name of [
      'flex',
      'background',
      'border',
      'font',
      'transform',
      'position',
      'top',
      'left',
      'box-shadow',
      'text-shadow',
      'transition',
      'animation',
    ]) {
      expect(unsupported, name).toContain(`\`${name}\``);
      expect(shape, name).not.toHaveProperty(camel(name));
    }
  });
});
