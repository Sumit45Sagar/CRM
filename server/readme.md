GET /
Returns { message: "CRM API is running" }. See app.js.

GET /health
Pings DB and returns { status: "ok" | "degraded", requestId }. See app.js.

POST /api/entities/:entityName
Creates a record for the entity defined in EntityMetadata. Validates required attributes, rejects unknown/read‑only fields, sets OwnerId and CreatedBy to the CRM user, writes audit log. See entities.routes.js and entity.service.js.

PATCH /api/entities/:entityName/:id
Updates allowed fields for a record, sets ModifiedBy, enforces optional owner access, writes audit log. See entities.routes.js and entity.service.js.

GET /api/entities/:entityName/:id
Fetches a single record; enforces optional owner access and excludes soft‑deleted rows if supported. See entities.routes.js and entity.service.js.

GET /api/entities/:entityName
Lists records with pagination, ordering, filtering, optional owner access, and soft‑delete exclusion. Returns { page, pageSize, totalCount, totalPages, data }. See entities.routes.js and entity.service.js.

DELETE /api/entities/:entityName/:id
Soft‑deletes if metadata supports it; otherwise hard delete. Enforces optional owner access and writes audit log. See entities.routes.js and entity.service.js.