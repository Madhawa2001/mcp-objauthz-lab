// Bridge the unchanged lab handlers to the v2 MCP server and preserve the
// deliberate S10/S11 header surfaces.
import { ResourceTemplate } from "@modelcontextprotocol/server";

export function createHttpToolAdapter(server, headers, principal) {
  const requestInfo = { headers: Object.fromEntries(headers) };
  return {
    registerTool(name, config, callback) {
      const { token: _token, ...inputSchema } = config.inputSchema;
      return server.registerTool(name, { ...config, inputSchema }, (args) =>
        callback({ ...args, token: principal.actorToken }, { requestInfo, principal }));
    },
    registerResource(name, template, config, callback) {
      const uriTemplate = template.uriTemplate.template.replace("://{token}/", "://");
      const v2Template = new ResourceTemplate(uriTemplate, { list: undefined });
      return server.registerResource(name, v2Template, config, (uri, variables) =>
        callback(uri, { ...variables, token: principal.actorToken }, { principal }));
    },
  };
}
