# Architecture

This submission implements the local item-management route surface:

- `POST /api/items`
- `GET /api/items/:id`
- `PUT /api/items/:id`
- `GET /api/items`
- `POST /api/items/:id/versions`
- `GET /api/items/:id/audit`

The goal is to keep the implementation reliable and reviewable within the timebox, while documenting the AWS and DynamoDB design needed for a production deployment.

## API Design

The local HTTP server in `src/server.ts` adapts requests into handler calls. The same handlers are usable from the Lambda adapter in `src/lambda.ts`, so the local and cloud entry points share validation, storage access, and error handling.

Handlers return a small `{ statusCode, body }` result. They validate input with Zod, call the storage interface, and map expected failures to HTTP responses:

- `201` for successful creation
- `200` for successful reads and updates
- `400` for invalid JSON or invalid request bodies
- `404` for missing items or routes
- `500` for unexpected server failures

## Data Model

The item shape follows the assignment model:

- top-level item identity and classification fields
- `content` for the actual exam prompt and answer material
- `metadata` for author, lifecycle status, tags, timestamps, and version
- `securityLevel` for future access-control policy

Local development uses the provided in-memory storage. On create, storage assigns `id`, `created`, `lastModified`, and `version: 1`. On update, storage merges partial `content` and `metadata`, updates `lastModified`, increments `version`, and records the new version in memory history.

## DynamoDB Schema

The Terraform defines an `items` DynamoDB table with:

- Partition key: `itemKey`
- Sort key: `recordKey`
- GSI: `ItemsByStatus` for status queues
- GSI: `ItemsBySubject` for subject queues
- Billing: on-demand
- Encryption: AWS-managed server-side encryption
- Recovery: point-in-time recovery enabled

### Primary Records

The table uses a single-table `itemKey`/`recordKey` layout. Storage keys are persistence fields only; the API response still returns the assignment domain shape and keeps `metadata.version` inside `metadata`.

| Record | itemKey | recordKey | Notes |
| --- | --- | --- | --- |
| Current item | `ITEM#<id>` | `METADATA` | Latest item state used by `GET /api/items/:id` and list queries. |
| Version snapshot | `ITEM#<id>` | `VERSION#<paddedVersion>` | Immutable item version, for example `VERSION#000004`. |
Current item records also carry denormalized top-level attributes used only for indexes:

- `statusKey = STATUS#<metadata.status>`
- `statusUpdatedKey = UPDATED#<metadata.lastModified>#ITEM#<id>`
- `subjectKey = SUBJECT#<subject>`
- `subjectUpdatedKey = UPDATED#<metadata.lastModified>#ITEM#<id>`

Version records do not need secondary index keys because they are read by item partition and `begins_with(recordKey, VERSION#)`.

### Secondary Indexes

The indexes mirror the filters needed by the API without adding optional low-value indexes for every item field.

| Index | Keys | Query supported | Record attributes |
| --- | --- | --- | --- |
| `ItemsByStatus` | `statusKey`, `statusUpdatedKey` | List current items by workflow status, newest first. | `statusKey=STATUS#<status>`, `statusUpdatedKey=UPDATED#<lastModified>#ITEM#<id>` |
| `ItemsBySubject` | `subjectKey`, `subjectUpdatedKey` | List current items by subject, newest first. | `subjectKey=SUBJECT#<subject>`, `subjectUpdatedKey=UPDATED#<lastModified>#ITEM#<id>` |

Combined filters such as subject plus status query `ItemsByStatus` for the status queue and filter the returned records by subject in the application. That can read extra records, but it keeps the challenge design small. If subject/status review queues became a high-volume path, a composite index would be a measured optimization. Unfiltered `GET /api/items` uses a bounded scan filtered to `recordKey = METADATA`.

### Tag Lookup Records

DynamoDB cannot index each value inside the `metadata.tags` array with a single GSI entry. For tag search, the table would write small inverted-index records alongside the current item:

| Access pattern | itemKey | recordKey | Notes |
| --- | --- | --- | --- |
| List current items by tag | `TAG#<tag>` | `ITEM#<id>` | One lookup record per tag; delete and recreate these records when tags change. |

These tag records can project only `id`, `subject`, `status`, `lastModified`, and `securityLevel` to keep them small. The API can fetch full item records by id after reading tag matches.

### Fields Not Indexed

`itemType`, `difficulty`, `securityLevel`, and `author` are intentionally not first-class indexes in this design. They are useful filters after narrowing by subject/status or tag, but standalone queries like "all difficulty 3 items" are likely too broad and low-value for the first version. If one of those access patterns became important, I would add a composite index based on the measured query rather than include a third index up front.

Local tests use memory storage by default. The optional DynamoDB storage implementation follows this table shape when `USE_DYNAMODB=true`.

### Audit Events

Audit events use a separate DynamoDB table instead of sharing the item/version table. That keeps operational history independent from the item aggregate and leaves room for different retention, permissions, and cross-item audit workflows later.

| Table | Partition key | Sort key | Notes |
| --- | --- | --- | --- |
| `audit_events` | `itemId` | `timestamp` | Append-only events for create, update, delete, and explicit version creation. |

Audit records include `action`, `actor`, `changes`, and `version`. The current `GET /api/items/:id/audit` path reads this table by `itemId` in timestamp order.

## Infrastructure

Terraform is used instead of CDK. It defines:

- API Gateway HTTP API with routes for the three implemented endpoints
- One shared Node.js Lambda function
- DynamoDB table for current items and version records
- DynamoDB audit-events table
- IAM role with least-privilege DynamoDB and CloudWatch Logs access
- CloudWatch log group with 14-day retention
- Environment variables for table configuration

A shared Lambda keeps the challenge scope small and avoids repeating handler packaging for each endpoint. In a larger service, separate Lambdas per resource or command could improve isolation and per-route scaling controls.

## Security

The API validates request payloads before writing to storage. Terraform scopes Lambda permissions to the item table and its indexes instead of broad DynamoDB access. DynamoDB encryption and point-in-time recovery are enabled by default.

Authentication and authorization are not implemented. In production, API Gateway JWT authorizers or IAM authorization would be added, and `securityLevel` would drive access policy decisions for secure and highly secure items.

## Scalability and Performance

The documented DynamoDB design keeps primary item reads and writes single-partition operations. Version history is stored under the same item partition. Audit events live in their own table and are read by `itemId`. The GSIs are scoped to current items and support targeted queues without table scans.

## Trade-Offs and Future Improvements

Implemented now:

- create, get, and update endpoints
- list, explicit version, and audit endpoints
- validation and focused error handling
- version incrementing on update
- optional DynamoDB storage with `itemKey`/`recordKey`, `ItemsByStatus`, and `ItemsBySubject`
- separate DynamoDB audit-events table
- local tests for core success and failure cases
- Terraform for the intended AWS deployment

Deferred:

- deletion
- authentication and authorization
- deployment packaging automation
