/**
 * OpenAPI 3.1 generated from metadata (§10.1): every object — standard or custom — gets typed
 * CRUD + transition endpoints the moment it is published.
 */
import type { FieldDef, ObjectDef } from '@scos/kernel';

function schemaFor(f: FieldDef): Record<string, unknown> {
  const base = { description: f.helpText ?? f.label, readOnly: f.readOnly || ['formula', 'rollup', 'autonumber'].includes(f.type) || undefined };
  switch (f.type) {
    case 'integer':
    case 'rating':
      return { ...base, type: 'integer' };
    case 'decimal':
    case 'percent':
    case 'duration':
    case 'rollup':
      return { ...base, type: 'number' };
    case 'money':
      return { ...base, $ref: '#/components/schemas/Money' };
    case 'boolean':
      return { ...base, type: 'boolean' };
    case 'date':
      return { ...base, type: 'string', format: 'date' };
    case 'datetime':
      return { ...base, type: 'string', format: 'date-time' };
    case 'email':
      return { ...base, type: 'string', format: 'email' };
    case 'url':
      return { ...base, type: 'string', format: 'uri' };
    case 'select':
      return { ...base, type: 'string', enum: f.options?.map((o) => o.value) };
    case 'multiselect':
      return { ...base, type: 'array', items: { type: 'string', enum: f.options?.map((o) => o.value) } };
    case 'tags':
      return { ...base, type: 'array', items: { type: 'string' } };
    case 'lookup':
    case 'user':
      return { ...base, type: 'string', format: 'uuid', 'x-references': f.lookupObject ?? 'user' };
    case 'json':
    case 'address':
      return { ...base, type: 'object' };
    case 'formula':
      return { ...base, readOnly: true, ...(f.formulaType === 'money' ? { $ref: '#/components/schemas/Money' } : { type: f.formulaType === 'boolean' ? 'boolean' : f.formulaType === 'text' || f.formulaType === 'date' ? 'string' : 'number' }) };
    default:
      return { ...base, type: 'string', maxLength: f.maxLength, pattern: f.pattern };
  }
}

export function buildOpenApi(defs: ObjectDef[]) {
  const paths: Record<string, unknown> = {};
  const schemas: Record<string, unknown> = {
    Money: { type: 'object', required: ['amount_minor', 'currency'], properties: { amount_minor: { type: 'integer' }, currency: { type: 'string', pattern: '^[A-Z]{3}$' } } },
    Problem: { type: 'object', properties: { type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' }, code: { type: 'string' }, errors: { type: 'array' }, request_id: { type: 'string' } } },
  };
  for (const d of defs) {
    const name = d.apiName.replace(/(^|_)(\w)/g, (_, __, c: string) => c.toUpperCase());
    schemas[name] = {
      type: 'object',
      description: d.description,
      properties: Object.fromEntries(d.fields.map((f) => [f.key, schemaFor(f)])),
      required: d.fields.filter((f) => f.required).map((f) => f.key),
    };
    const ref = { $ref: `#/components/schemas/${name}` };
    const err = { '4XX': { description: 'Problem', content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } } } };
    paths[`/api/v1/objects/${d.apiName}/records`] = {
      get: { tags: [d.label], summary: `List ${d.pluralLabel}`, 'x-permission': `${d.apiName}:read`, parameters: [{ name: 'q', in: 'query' }, { name: 'sort', in: 'query' }, { name: 'limit', in: 'query' }, { name: 'cursor', in: 'query' }], responses: { 200: { description: 'OK' }, ...err } },
      post: { tags: [d.label], summary: `Create ${d.label}`, 'x-permission': `${d.apiName}:create`, parameters: [{ name: 'Idempotency-Key', in: 'header' }], requestBody: { content: { 'application/json': { schema: ref } } }, responses: { 201: { description: 'Created' }, ...err } },
    };
    paths[`/api/v1/objects/${d.apiName}/records/{id}`] = {
      get: { tags: [d.label], summary: `Get ${d.label}`, 'x-permission': `${d.apiName}:read`, responses: { 200: { description: 'OK' }, ...err } },
      patch: { tags: [d.label], summary: `Update ${d.label}`, 'x-permission': `${d.apiName}:update`, parameters: [{ name: 'If-Match', in: 'header' }], requestBody: { content: { 'application/json': { schema: ref } } }, responses: { 200: { description: 'OK' }, ...err } },
      delete: { tags: [d.label], summary: `Archive ${d.label}`, 'x-permission': `${d.apiName}:delete`, responses: { 200: { description: 'OK' }, ...err } },
    };
    if (d.workflow)
      paths[`/api/v1/objects/${d.apiName}/records/{id}/actions/{transitionKey}`] = {
        post: {
          tags: [d.label],
          summary: `Run a ${d.label} workflow transition`,
          'x-permission': `${d.apiName}:transition`,
          parameters: [{ name: 'transitionKey', in: 'path', schema: { type: 'string', enum: d.workflow.transitions.map((t) => t.key) } }],
          responses: { 200: { description: 'OK' }, ...err },
        },
      };
  }
  return { openapi: '3.1.0', info: { title: 'Software Company OS API', version: '1.0.0', description: 'Generated from live metadata. Every endpoint is authorized by the kernel policy engine.' }, paths, components: { schemas, securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } }, security: [{ bearer: [] }] };
}
