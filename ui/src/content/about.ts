export const PRD_ID = 'PRD-CH53-GOVERNANCE';
export const PRD_PATH = 'PRDs/PRD-CH53-GOVERNANCE.md';

export const PURPOSE =
  'A platform component that records every governed action in a hash-chained audit log with no update or delete path. ' +
  'Auditors page through the log with keyset pagination, verify that the chain is complete and unaltered, and export ' +
  'filtered CSV that is stored under write-once retention.';

/** What the code does today. Each line is checked against app/main.py and app/tools.py. */
export const IMPLEMENTED: string[] = [
  'POST /v1/audit/records appends one record (role writer) and returns it sealed with prev_hash and hash.',
  'GET /v1/audit/records lists records newest first with keyset paging (limit 1 to 200, default 50) and filters for actor, action, resource type, outcome and time range.',
  'GET /v1/audit/verify walks the tenant chain and reports the first altered, missing, reordered or unlinked record.',
  'GET /v1/audit/export.csv returns the filtered rows as CSV (role compliance); the download is itself recorded.',
  'POST /v1/audit/exports stores the filtered CSV write-once and returns the row count and sha256 (role compliance).',
  'Masking of emails, card-like and phone-like text, and refusal of secret-named keys, before storage.',
  'MCP server (app/mcp_server.py) exposes audit.record, audit.list, audit.verify and audit.export_csv over stdio.',
  'PostgresAuditStore with a trigger that refuses UPDATE, DELETE and TRUNCATE, run by docker compose.',
  'Unit tests in tests/unit with no network and no AWS credentials.',
];

/** Deviations stated in the README. */
export const DEVIATIONS: string[] = [
  'No app/llm.py and no LangGraph. This component calls no model and has no approval loop. agent.py holds the governed-action wrapper instead.',
  'AWS only, no Azure, as the batch rules require.',
];

export interface AcceptanceCriterion {
  criterion: string;
  status: 'Met (offline)' | 'Partly met' | 'Not run';
  evidence: string;
}

/** PRD section 8, with the evidence the repository holds for each. */
export const ACCEPTANCE: AcceptanceCriterion[] = [
  {
    criterion: 'No update or delete path exists in the code or the IAM policy (tested)',
    status: 'Partly met',
    evidence: 'tests/unit/test_append_only.py checks the code and the IAM file. The policy is not deployed to an AWS account, so its allow and deny sets are only checked as a file.',
  },
  {
    criterion: 'Pagination returns no duplicates or gaps while new records are added',
    status: 'Met (offline)',
    evidence: 'tests/unit/test_pagination.py: test_pagination_has_no_duplicates_or_gaps_while_new_records_arrive',
  },
  {
    criterion: "An export's row count equals the filtered list count",
    status: 'Met (offline)',
    evidence: 'tests/unit/test_export_and_verify.py: test_export_row_count_equals_filtered_list_count',
  },
  {
    criterion: 'Each governed action produces exactly one record',
    status: 'Met (offline)',
    evidence: 'tests/unit/test_agent.py: test_successful_action_writes_exactly_one_success_record',
  },
  {
    criterion: 'Week 3 of the plan: AWS deployment, dashboards, runbook and acceptance tests in an AWS account',
    status: 'Not run',
    evidence: 'No AWS account was used. infra/iam/audit-writer-policy.json is an example file with placeholder account and bucket names.',
  },
];
