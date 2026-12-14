import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { HTTP_CONTROLLERS } from '../../../src/presentation/http/controllers';
import { loadOpenApiDocument } from '../../../src/presentation/http/openapi/openapi-document';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function contractOperations(): string[] {
  const doc = loadOpenApiDocument();
  return Object.entries(doc.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((m) => HTTP_METHODS.includes(m))
      .map((m) => `${m.toUpperCase()} ${path}`),
  );
}

function implementedRoutes(): string[] {
  const join = (...parts: string[]) => '/' + parts.flatMap((p) => p.split('/')).filter(Boolean).join('/');
  return HTTP_CONTROLLERS.flatMap((controller) => {
    const base: string = Reflect.getMetadata(PATH_METADATA, controller) ?? '';
    const proto = controller.prototype as unknown as Record<string, unknown>;
    return Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor' && Reflect.hasMetadata(PATH_METADATA, proto[name] as object))
      .map((name) => {
        const handler = proto[name] as object;
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
        const path = join(base, Reflect.getMetadata(PATH_METADATA, handler) as string).replace(/:(\w+)/g, '{$1}');
        return `${method} ${path}`;
      });
  });
}

describe('Contrato OpenAPI ↔ controladores', () => {
  it('el contrato es OpenAPI 3 y todas sus operaciones tienen operationId', () => {
    const doc = loadOpenApiDocument();
    expect(doc.openapi).toMatch(/^3\./);
    for (const item of Object.values(doc.paths)) {
      for (const [method, op] of Object.entries(item)) {
        if (HTTP_METHODS.includes(method)) expect((op as { operationId?: string }).operationId).toBeTruthy();
      }
    }
  });

  it('cada operación del contrato está implementada, y no hay rutas fuera del contrato', () => {
    expect(implementedRoutes().sort()).toEqual(contractOperations().sort());
  });
});
