import { handleRequest } from './ai.mjs';

Deno.serve((request) =>
  handleRequest(request, {
    get: (name: string) => Deno.env.get(name),
  }),
);