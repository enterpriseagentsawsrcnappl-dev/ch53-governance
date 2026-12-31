export interface Question {
  id: string;
  question: string;
  options: [string, string, string, string];
  /** Index into options of the single correct answer. */
  answer: 0 | 1 | 2 | 3;
  explanation: string;
}

/** Each question is answerable from this project's code or README. Options are plain text, one correct answer each. */
export const QUESTIONS: Question[] = [
  {
    id: 'store-methods',
    question: 'Which methods does the AuditStore protocol declare?',
    options: ['append, query and chain', 'append, update and chain', 'insert, select and delete', 'write, read and truncate'],
    answer: 0,
    explanation: 'app/store.py says "Append and read only" and declares append, query and chain. There is no update or delete method.',
  },
  {
    id: 'tenant-header',
    question: 'Which request header sets the tenant for an audit call?',
    options: ['X-Tenant-Id', 'a tenant_id field in the JSON body', 'a tenant_id query parameter', 'X-Role'],
    answer: 0,
    explanation: 'app/main.py get_tenant() reads the X-Tenant-Id header and returns 401 when it is missing. The body and query never set the tenant.',
  },
  {
    id: 'export-role',
    question: 'Which role may download the CSV from GET /v1/audit/export.csv?',
    options: ['writer', 'auditor', 'compliance', 'any role with a tenant'],
    answer: 2,
    explanation: 'ROLE_CAPABILITIES in app/tools.py gives export:download only to compliance. Auditors can read and verify but get 403 on export.',
  },
  {
    id: 'cursor-field',
    question: 'What value does the keyset cursor for GET /v1/audit/records carry?',
    options: ['the timestamp of the last row', 'the event_id of the last row', 'the seq of the last row', 'the hash of the last row'],
    answer: 2,
    explanation: 'app/tools.py encodes {"seq": n} as base64url. Seq is unique and increases per tenant, so a new record cannot shift an older page.',
  },
  {
    id: 'page-size',
    question: 'What are the default and maximum page sizes for the record list?',
    options: ['default 10, maximum 100', 'default 50, maximum 200', 'default 20, maximum 500', 'default 50, maximum 1000'],
    answer: 1,
    explanation: 'app/main.py sets limit to default 50 with ge=1 and le=200. list_records() also clamps the value to 1 to 200.',
  },
  {
    id: 'write-failure',
    question: 'A store write still fails after the bounded retries. What does the API return?',
    options: ['201 with a warning field', '503 with code audit_unavailable', '500 with no code', 'the record is kept in memory and retried later'],
    answer: 1,
    explanation: 'AuditLog.record() raises 503 audit_unavailable and says the action is not reported as successful. Failures are never treated as success.',
  },
  {
    id: 'same-event-id',
    question: 'A write reuses an event_id with different content. What happens?',
    options: ['201 and the new content overwrites the old record', '200 with the stored record', '409 with code idempotency_conflict', '422 with code validation_error'],
    answer: 2,
    explanation: 'The content digest differs, so the store raises IdempotencyConflict and AuditLog.record() returns 409 idempotency_conflict. The same content returns the stored record.',
  },
  {
    id: 'csv-formula',
    question: 'A value in the record starts with "=". What does the CSV export do with it?',
    options: ['writes the cell unchanged', 'drops the row', 'prefixes a single quote so a spreadsheet shows text', 'returns 422 for the whole export'],
    answer: 2,
    explanation: '_csv_cell() in app/tools.py prefixes a single quote to cells that start with =, +, -, @, a tab or a carriage return.',
  },
  {
    id: 'methods',
    question: 'Which HTTP methods does the audit API expose?',
    options: ['GET and POST only', 'GET, POST, PUT and DELETE', 'GET, PATCH and DELETE', 'POST only'],
    answer: 0,
    explanation: 'The README and tests/unit/test_api.py (test_no_update_or_delete_method_is_published) show only GET and POST routes. There is no PUT, PATCH or DELETE.',
  },
  {
    id: 'event-size',
    question: 'What is the largest event payload the API accepts?',
    options: ['1 KB', '4096 bytes', '64 KB', 'no limit'],
    answer: 1,
    explanation: 'MAX_EVENT_BYTES is 4096 in app/tools.py. check_event() returns 422 event_too_large above it.',
  },
];
