// Quoted verbatim from the README section "Not exercised". Generated from README.md; do not edit by hand.
export const NOT_EXERCISED: string[] = [
  "`PostgresAuditStore` under load or with concurrent writers. The compose stack runs it against a live database and seeds demo records; the schema and trigger SQL are checked as strings in unit tests only.",
  "`S3ExportSink` (Object Lock and KMS). Only the in-memory sink is tested.",
  "Load, failover and multi-instance runs of the compose stack. The stack is checked only by a health request, the UI smoke checks and the screenshots.",
  "IAM policy in a real AWS account. The file is checked for its allow and deny sets only.",
  "DynamoDB as the audit table. The PRD lists it as an option. This project uses PostgreSQL 16 in compose; Aurora PostgreSQL, the PRD's other option, is not deployed.",
  "Concurrent writers across processes. The advisory lock is in the PostgreSQL path, which is not exercised.",
  "Reconnect after a dropped database connection. The adapter does not reconnect; a restart is needed.",
  "Tail truncation. Deleting the last record cannot be detected from the chain alone. Anchor the head hash",
  "Legal retention schedules, regulatory formats beyond CSV, anomaly monitoring, and production readiness, all out of",
];
