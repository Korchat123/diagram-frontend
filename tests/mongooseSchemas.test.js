import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseMongooseSchemas } from '../src/utils/mongooseSchemas.js';

test('parses every project schema and every declared field', async () => {
  const sources = await Promise.all([
    readFile(new URL('../../backend/src/models/DiagramRun.js', import.meta.url), 'utf8'),
    readFile(new URL('../../backend/src/models/Conversion.js', import.meta.url), 'utf8'),
  ]);
  const schemas = parseMongooseSchemas(sources.join('\n'));

  assert.deepEqual(schemas.map((schema) => schema.name), [
    'File',
    'Output',
    'TypedDiagram',
    'DiagramRun',
    'Conversion',
  ]);
  assert.deepEqual(
    schemas.find((schema) => schema.name === 'DiagramRun').fields.map((field) => field.name),
    ['sourceType', 'repoUrl', 'branch', 'files', 'mdmap', 'diagram', 'markdown', 'html', 'css', 'outputs', 'diagrams'],
  );
  assert.equal(schemas.find((schema) => schema.name === 'DiagramRun').fields.find((field) => field.name === 'files').relation, 'File');
  assert.equal(schemas.find((schema) => schema.name === 'DiagramRun').fields.find((field) => field.name === 'diagrams').relation, 'TypedDiagram');
});

test('ignores schema examples inside strings and comments', () => {
  const schemas = parseMongooseSchemas(`
    const fixture = "const FakeSchema = new Schema({ fake: String })";
    // const CommentSchema = new Schema({ ignored: Boolean });
    const RealSchema = new Schema({ value: String });
    export default mongoose.model('Real', RealSchema);
  `);

  assert.deepEqual(schemas.map((schema) => schema.name), ['Real']);
});

test('marks Mongo id and explicit primary-key fields as keys', () => {
  const schemas = parseMongooseSchemas(`
    const ItemSchema = new Schema({
      _id: ObjectId,
      externalId: { type: String, primaryKey: true },
      owner: { type: ObjectId, ref: 'User' }
    });
  `);

  assert.equal(schemas[0].fields.find((field) => field.name === '_id').key, true);
  assert.equal(schemas[0].fields.find((field) => field.name === 'externalId').key, true);
  assert.equal(schemas[0].fields.find((field) => field.name === 'owner').relation, 'User');
  assert.equal(schemas[0].fields.find((field) => field.name === 'owner').relationKind, 'ref');
});

test('retains array and uniqueness metadata for relationship cardinality', () => {
  const schemas = parseMongooseSchemas(`
    const GroupSchema = new Schema({
      members: [{ type: ObjectId, ref: 'User' }],
      owner: { type: ObjectId, ref: 'User', unique: true }
    });
  `);

  assert.equal(schemas[0].fields.find((field) => field.name === 'members').many, true);
  assert.equal(schemas[0].fields.find((field) => field.name === 'owner').unique, true);
});
