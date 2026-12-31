export interface ToolEntry {
  name: string;
  version: string;
  kind: 'Python library' | 'Node library' | 'Build tool' | 'Container image' | 'Standard library' | 'Runtime';
  role: string;
  where: string;
}

/**
 * Taken from ch53-governance/pyproject.toml, ui/package.json and ui/package-lock.json, and from the Dockerfiles
 * and docker-compose.yml. No cloud vendor SDK other than boto3 (AWS) is used. No Azure entries.
 */
export const TOOLS: ToolEntry[] = [
  { name: 'Python', version: '3.12 (python:3.12-slim image)', kind: 'Runtime', role: 'Runs the API, the MCP server and the tests.', where: 'Dockerfile, pyproject.toml requires-python' },
  { name: 'FastAPI', version: '0.169.0', kind: 'Python library', role: 'HTTP routes, dependency injection and the generated OpenAPI document at /openapi.json and Swagger at /docs.', where: 'app/main.py' },
  { name: 'Uvicorn', version: '0.38.0', kind: 'Python library', role: 'ASGI server that runs the FastAPI app in the container.', where: 'Dockerfile CMD' },
  { name: 'Pydantic', version: '2.14.4', kind: 'Python library', role: 'Request and response models (RecordIn, RecordOut, PageOut and others) with validation.', where: 'app/main.py' },
  { name: 'pydantic-settings', version: '2.10.1', kind: 'Python library', role: 'Reads Settings from GOVERNANCE_* environment variables.', where: 'app/config.py' },
  { name: 'psycopg (binary)', version: '3.3.11', kind: 'Python library', role: 'PostgreSQL driver for PostgresAuditStore, including the advisory lock and the append-only schema.', where: 'app/store.py' },
  { name: 'MCP Python SDK (FastMCP)', version: '1.30.0', kind: 'Python library', role: 'Serves the four audit tools over stdio for an MCP host.', where: 'app/mcp_server.py' },
  { name: 'boto3', version: '1.40.0', kind: 'Python library', role: 'AWS SDK for S3ExportSink (Object Lock, KMS). Only used when GOVERNANCE_EXPORT_BUCKET is set.', where: 'app/store.py: S3ExportSink' },
  { name: 'hashlib, csv, base64, json', version: 'standard library', kind: 'Standard library', role: 'SHA-256 seals, CSV export, cursor encoding and canonical JSON.', where: 'app/tools.py' },
  { name: 'pytest', version: '8.4.1', kind: 'Python library', role: 'Unit test runner (tests/unit, no network, no AWS).', where: 'pyproject.toml test extra, pytest.ini' },
  { name: 'httpx', version: '0.29.0', kind: 'Python library', role: 'HTTP client used by the FastAPI TestClient in the API tests.', where: 'tests/unit/test_api.py' },
  { name: 'pytest-cov', version: '6.2.1', kind: 'Python library', role: 'Line coverage of app/.', where: 'pyproject.toml test extra' },
  { name: 'PostgreSQL 16 (pgvector image)', version: 'pgvector/pgvector:pg16', kind: 'Container image', role: 'Database for the audit table in compose. The audit schema uses ordinary columns and jsonb, not a vector type.', where: 'docker-compose.yml postgres service' },
  { name: 'Node.js', version: '22 (node:22-alpine image)', kind: 'Runtime', role: 'Builds and serves the UI container.', where: 'ui/Dockerfile' },
  { name: 'React', version: '18.3.1', kind: 'Node library', role: 'UI components and state.', where: 'ui/src' },
  { name: 'React Router', version: '7.18.8', kind: 'Node library', role: 'Left-menu routes and the Knowledge Base tabs.', where: 'ui/src/App.tsx' },
  { name: 'Vite', version: '7.3.8', kind: 'Build tool', role: 'Dev server, production build and preview. Proxies /v1, /health, /openapi.json and /docs to the API.', where: 'ui/vite.config.ts' },
  { name: '@vitejs/plugin-react', version: '4.7.0', kind: 'Build tool', role: 'React support for Vite.', where: 'ui/vite.config.ts' },
  { name: 'TypeScript', version: '5.9.3', kind: 'Build tool', role: 'Type checking in npm run build.', where: 'ui/tsconfig.json' },
  { name: 'Vitest', version: '3.2.7', kind: 'Node library', role: 'Unit tests for the UI, run offline with a mocked fetch.', where: 'ui/src/**/*.test.tsx' },
  { name: 'jsdom', version: '31.3.0', kind: 'Node library', role: 'Browser-like DOM for the UI tests.', where: 'ui/vite.config.ts test environment' },
  { name: '@testing-library/react and @testing-library/dom', version: '16.3.3 and 10.4.2', kind: 'Node library', role: 'Renders components and queries them the way a user does.', where: 'ui/src/**/*.test.tsx' },
  { name: '@vitest/coverage-v8', version: '3.2.7', kind: 'Node library', role: 'Coverage report for npm test.', where: 'ui/package.json test script' },
];
