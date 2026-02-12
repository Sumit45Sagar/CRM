const crypto = require("crypto");
const { poolPromise, sql } = require("../db/db");
const { getCrmUserId } = require("./crmUser.service");
const { writeAudit } = require("./audit.service");

function isSafeIdentifier(name) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

function wrapIdentifier(name) {
  if (!isSafeIdentifier(name)) {
    return null;
  }
  return `[${name}]`;
}

function buildAttributeMap(recordset) {
  const attributes = new Map();
  for (const attr of recordset) {
    const key = String(attr.LogicalName || "").toLowerCase();
    if (key) {
      attributes.set(key, attr);
    }
  }
  return attributes;
}

function getPrimaryIdAttribute() {
  return "id";
}

function getOwnerClause() {
  if (process.env.ENFORCE_OWNER !== "true") {
    return null;
  }
  return "(b.owner_id = @authUserId OR b.created_by = @authUserId)";
}

function getSoftDeleteClause() {
  return "b.is_deleted = 0";
}

function isValidEntityName(name) {
  return isSafeIdentifier(name);
}

const RESERVED_FIELDS = new Set([
  "id",
  "created_on",
  "created_by",
  "modified_on",
  "modified_by",
  "owner_id",
  "state_code",
  "status_code",
  "version_number",
  "owning_business_unit",
  "is_deleted",
  "deleted_on",
  "deleted_by",
  "shard_id",
  "tenant_id",
]);

function isReservedField(name) {
  return RESERVED_FIELDS.has(String(name || "").toLowerCase());
}

function parseFilterString(filterString) {
  if (!filterString) {
    return [];
  }

  if (typeof filterString !== "string") {
    return null;
  }

  const pairs = filterString.split(",").map((part) => part.trim()).filter(Boolean);
  const filters = [];

  for (const pair of pairs) {
    const [rawKey, ...rest] = pair.split(":");
    if (!rawKey || rest.length === 0) {
      return null;
    }

    const key = rawKey.trim();
    const value = rest.join(":").trim();

    if (!key) {
      return null;
    }

    filters.push({ key, value });
  }

  return filters;
}

function buildFilterConditions(attrMap, filters, request) {
  const conditions = [];

  for (const filter of filters) {
    const key = String(filter.key || "").toLowerCase();
    if (!attrMap.has(key)) {
      return { error: `Invalid filter field: ${filter.key}` };
    }

    const columnName = wrapIdentifier(key);
    if (!columnName) {
      return { error: `Invalid filter field: ${filter.key}` };
    }

    const paramName = `filter_${key}`;
    conditions.push(`e.${columnName} = @${paramName}`);
    request.input(paramName, filter.value);
  }

  return { conditions };
}

exports.createEntity = async (req, res) => {
  const entityName = req.params.entityName.toLowerCase();
  const payload = req.body;

  if (!isValidEntityName(entityName)) {
    return res.status(400).json({ message: "Invalid entity name" });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return res.status(400).json({ message: "Invalid request body" });
  }

  if (Object.keys(payload).length === 0) {
    return res.status(400).json({ message: "Request body cannot be empty" });
  }

  const payloadLower = Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [String(key).toLowerCase(), value])
  );

  try {
    const pool = await poolPromise;

    const entityMeta = await pool.request()
      .input("LogicalName", entityName)
      .query(`
        SELECT entity_id AS EntityId,
               schema_name AS SchemaName,
               primary_name_attribute AS PrimaryNameAttribute
        FROM EntityMetadata
        WHERE logical_name = @LogicalName
      `);

    if (!entityMeta.recordset.length) {
      return res.status(404).json({ message: "Entity not found" });
    }

    const { SchemaName } = entityMeta.recordset[0];
    const tableName = wrapIdentifier(SchemaName);
    if (!tableName) {
      return res.status(400).json({ message: "Invalid entity schema" });
    }

    const attrs = await pool.request()
      .input("EntityLogicalName", entityName)
      .query(`
        SELECT
          attribute_id AS AttributeId,
          entity_logical_name AS EntityLogicalName,
          logical_name AS LogicalName,
          data_type AS DataType,
          is_required AS IsRequired,
          is_searchable AS IsSearchable,
          is_primary_name AS IsPrimaryName
        FROM AttributeMetadata
        WHERE entity_logical_name = @EntityLogicalName
      `);

    const attrMap = buildAttributeMap(attrs.recordset);
    const primaryIdAttribute = getPrimaryIdAttribute();
    const primaryIdColumn = primaryIdAttribute ? wrapIdentifier(primaryIdAttribute) : null;

    if (!primaryIdAttribute || !primaryIdColumn) {
      return res.status(400).json({ message: "Primary id attribute not found" });
    }

    for (const attr of attrs.recordset) {
      const logicalName = String(attr.LogicalName || "").toLowerCase();
      if (attr.IsRequired && payloadLower[logicalName] == null) {
        return res.status(400).json({
          message: `Missing required field: ${attr.LogicalName}`,
        });
      }
    }

    const crmUserId = await getCrmUserId(
      req.auth.sub,
      req.auth.preferred_username,
      {
        fullName: req.auth?.name || null,
        email: req.auth?.email || null,
      }
    );

    const tenantId = payloadLower.tenant_id || process.env.DEFAULT_TENANT_ID;
    if (!tenantId) {
      return res.status(400).json({ message: "tenant_id is required" });
    }

    const owningBusinessUnit = payloadLower.owning_business_unit || process.env.DEFAULT_OWNING_BUSINESS_UNIT_ID || crmUserId;
    const shardId = parseInt(payloadLower.shard_id, 10) || parseInt(process.env.DEFAULT_SHARD_ID, 10) || 1;
    const newId = crypto.randomUUID();

    const tx = new sql.Transaction(pool);
    try {
      await tx.begin();

      const entityRequest = new sql.Request(tx);
      const columns = ["[id]", "[tenant_id]"];
      const values = ["@Id", "@TenantId"];

      for (const [rawKey, value] of Object.entries(payload)) {
        const key = String(rawKey || "").toLowerCase();
        if (key === "tenant_id" || key === "owning_business_unit" || key === "shard_id") {
          continue;
        }
        if (isReservedField(key)) {
          await tx.rollback();
          return res.status(400).json({ message: `Read-only field: ${rawKey}` });
        }
        const attr = attrMap.get(key);
        if (!attr) {
          await tx.rollback();
          return res.status(400).json({ message: `Unknown field: ${rawKey}` });
        }
        const columnName = wrapIdentifier(key);
        if (!columnName) {
          await tx.rollback();
          return res.status(400).json({ message: `Invalid field: ${rawKey}` });
        }
        columns.push(columnName);
        values.push(`@${key}`);
        entityRequest.input(key, value);
      }

      entityRequest.input("Id", newId);
      entityRequest.input("TenantId", tenantId);

      const baseRequest = new sql.Request(tx);
      baseRequest
        .input("Id", newId)
        .input("CreatedBy", crmUserId)
        .input("ModifiedBy", crmUserId)
        .input("OwnerId", crmUserId)
        .input("OwningBusinessUnit", owningBusinessUnit)
        .input("TenantId", tenantId)
        .input("ShardId", shardId);

      await baseRequest.query(`
        INSERT INTO BaseEntity (
          id,
          created_by,
          modified_by,
          owner_id,
          owning_business_unit,
          tenant_id,
          shard_id
        )
        VALUES (
          @Id,
          @CreatedBy,
          @ModifiedBy,
          @OwnerId,
          @OwningBusinessUnit,
          @TenantId,
          @ShardId
        )
      `);

      await entityRequest.query(`
        INSERT INTO ${tableName} (${columns.join(", ")})
        VALUES (${values.join(", ")})
      `);

      await tx.commit();
    } catch (err) {
      if (tx && tx._aborted !== true) {
        try {
          await tx.rollback();
        } catch (rollbackErr) {
          console.error(rollbackErr);
        }
      }
      throw err;
    }

    await writeAudit(entityName, newId, "create", crmUserId);

    res.status(201).json({ message: "Record created successfully", id: newId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
};

exports.updateEntity = async (req, res) => {
  const entityName = req.params.entityName.toLowerCase();
  const recordId = req.params.id;
  const payload = req.body;

  if (!isValidEntityName(entityName)) {
    return res.status(400).json({ message: "Invalid entity name" });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return res.status(400).json({ message: "Invalid request body" });
  }

  try {
    const pool = await poolPromise;

    const entityMeta = await pool.request()
      .input("LogicalName", entityName)
      .query(`
        SELECT entity_id AS EntityId,
               schema_name AS SchemaName,
               primary_name_attribute AS PrimaryNameAttribute
        FROM EntityMetadata
        WHERE logical_name = @LogicalName
      `);

    if (!entityMeta.recordset.length) {
      return res.status(404).json({ message: "Entity not found" });
    }

    const { SchemaName } = entityMeta.recordset[0];
    const tableName = wrapIdentifier(SchemaName);
    if (!tableName) {
      return res.status(400).json({ message: "Invalid entity schema" });
    }

    const attrs = await pool.request()
      .input("EntityLogicalName", entityName)
      .query(`
        SELECT
          attribute_id AS AttributeId,
          entity_logical_name AS EntityLogicalName,
          logical_name AS LogicalName,
          data_type AS DataType,
          is_required AS IsRequired,
          is_searchable AS IsSearchable,
          is_primary_name AS IsPrimaryName
        FROM AttributeMetadata
        WHERE entity_logical_name = @EntityLogicalName
      `);

    const attrMap = buildAttributeMap(attrs.recordset);
    const primaryIdAttribute = getPrimaryIdAttribute();
    const primaryIdColumn = primaryIdAttribute ? wrapIdentifier(primaryIdAttribute) : null;
    const ownerClause = getOwnerClause();

    if (!primaryIdAttribute || !primaryIdColumn) {
      return res.status(400).json({ message: "Primary id attribute not found" });
    }

    const crmUserId = await getCrmUserId(
      req.auth.sub,
      req.auth.preferred_username,
      {
        fullName: req.auth?.name || null,
        email: req.auth?.email || null,
      }
    );

    const tx = new sql.Transaction(pool);
    try {
      await tx.begin();

      const entityRequest = new sql.Request(tx);
      const updates = [];

      for (const [rawKey, value] of Object.entries(payload)) {
        const key = String(rawKey || "").toLowerCase();
        if (isReservedField(key)) {
          await tx.rollback();
          return res.status(400).json({ message: `Read-only field: ${rawKey}` });
        }
        const attr = attrMap.get(key);
        if (!attr) {
          await tx.rollback();
          return res.status(400).json({ message: `Unknown field: ${rawKey}` });
        }
        const columnName = wrapIdentifier(key);
        if (!columnName) {
          await tx.rollback();
          return res.status(400).json({ message: `Invalid field: ${rawKey}` });
        }
        updates.push(`${columnName} = @${key}`);
        entityRequest.input(key, value);
      }

      if (updates.length === 0) {
        await tx.rollback();
        return res.status(400).json({ message: "No fields to update" });
      }

      entityRequest.input("recordId", recordId);
      if (ownerClause) {
        entityRequest.input("authUserId", crmUserId);
      }

      const entityResult = await entityRequest.query(`
        UPDATE e
        SET ${updates.join(", ")}
        FROM ${tableName} e
        JOIN BaseEntity b ON b.id = e.id
        WHERE e.${primaryIdColumn} = @recordId
        ${ownerClause ? `AND ${ownerClause}` : ""}
        AND b.is_deleted = 0
      `);

      const baseRequest = new sql.Request(tx);
      baseRequest.input("recordId", recordId);
      baseRequest.input("ModifiedBy", crmUserId);
      if (ownerClause) {
        baseRequest.input("authUserId", crmUserId);
      }

      await baseRequest.query(`
        UPDATE b
        SET b.modified_by = @ModifiedBy,
            b.modified_on = SYSUTCDATETIME()
        FROM BaseEntity b
        WHERE b.id = @recordId
        ${ownerClause ? `AND ${ownerClause}` : ""}
        AND b.is_deleted = 0
      `);

      await tx.commit();

      if (entityResult.rowsAffected[0] === 0) {
        return res.status(404).json({ message: "Record not found" });
      }
    } catch (err) {
      if (tx && tx._aborted !== true) {
        try {
          await tx.rollback();
        } catch (rollbackErr) {
          console.error(rollbackErr);
        }
      }
      throw err;
    }

    await writeAudit(entityName, recordId, "update", crmUserId);

    res.status(200).json({ message: "Record updated successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
};

exports.getEntity = async (req, res) => {
  const entityName = req.params.entityName.toLowerCase();
  const recordId = req.params.id;

  if (!isValidEntityName(entityName)) {
    return res.status(400).json({ message: "Invalid entity name" });
  }

  try {
    const pool = await poolPromise;

    const entityMeta = await pool.request()
      .input("LogicalName", entityName)
      .query(`
        SELECT entity_id AS EntityId,
               schema_name AS SchemaName,
               primary_name_attribute AS PrimaryNameAttribute
        FROM EntityMetadata
        WHERE logical_name = @LogicalName
      `);

    if (!entityMeta.recordset.length) {
      return res.status(404).json({ message: "Entity not found" });
    }

    const { SchemaName } = entityMeta.recordset[0];
    const tableName = wrapIdentifier(SchemaName);
    if (!tableName) {
      return res.status(400).json({ message: "Invalid entity schema" });
    }

    const attrs = await pool.request()
      .input("EntityLogicalName", entityName)
      .query(`
        SELECT
          attribute_id AS AttributeId,
          entity_logical_name AS EntityLogicalName,
          logical_name AS LogicalName,
          data_type AS DataType,
          is_required AS IsRequired,
          is_searchable AS IsSearchable,
          is_primary_name AS IsPrimaryName
        FROM AttributeMetadata
        WHERE entity_logical_name = @EntityLogicalName
      `);

    const attrMap = buildAttributeMap(attrs.recordset);
    const primaryIdAttribute = getPrimaryIdAttribute();
    const primaryIdColumn = primaryIdAttribute ? wrapIdentifier(primaryIdAttribute) : null;
    const ownerClause = getOwnerClause();
    const softDeleteClause = getSoftDeleteClause();

    if (!primaryIdAttribute || !primaryIdColumn) {
      return res.status(400).json({ message: "Primary id attribute not found" });
    }

    const request = pool.request();
    request.input("recordId", recordId);

    if (ownerClause) {
      const crmUserId = await getCrmUserId(
        req.auth.sub,
        req.auth.preferred_username,
        {
          fullName: req.auth?.name || null,
          email: req.auth?.email || null,
        }
      );
      request.input("authUserId", crmUserId);
    }

    const whereParts = [`e.${primaryIdColumn} = @recordId`];
    if (ownerClause) {
      whereParts.push(ownerClause);
    }
    if (softDeleteClause) {
      whereParts.push(softDeleteClause);
    }

    const result = await request.query(`
      SELECT
        e.*,
        b.created_on,
        b.created_by,
        b.modified_on,
        b.modified_by,
        b.owner_id,
        b.state_code,
        b.status_code,
        b.version_number,
        b.owning_business_unit,
        b.is_deleted,
        b.deleted_on,
        b.deleted_by,
        b.tenant_id AS base_tenant_id,
        b.shard_id
      FROM ${tableName} e
      JOIN BaseEntity b ON b.id = e.id
      WHERE ${whereParts.join(" AND ")}
    `);

    if (!result.recordset.length) {
      return res.status(404).json({ message: "Record not found" });
    }

    res.status(200).json(result.recordset[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
};

exports.listEntities = async (req, res) => {
  const entityName = req.params.entityName.toLowerCase();

  if (!isValidEntityName(entityName)) {
    return res.status(400).json({ message: "Invalid entity name" });
  }

  try {
    const pool = await poolPromise;

    const entityMeta = await pool.request()
      .input("LogicalName", entityName)
      .query(`
        SELECT entity_id AS EntityId,
               schema_name AS SchemaName,
               primary_name_attribute AS PrimaryNameAttribute
        FROM EntityMetadata
        WHERE logical_name = @LogicalName
      `);

    if (!entityMeta.recordset.length) {
      return res.status(404).json({ message: "Entity not found" });
    }

    const { SchemaName } = entityMeta.recordset[0];
    const tableName = wrapIdentifier(SchemaName);
    if (!tableName) {
      return res.status(400).json({ message: "Invalid entity schema" });
    }

    const attrs = await pool.request()
      .input("EntityLogicalName", entityName)
      .query(`
        SELECT
          attribute_id AS AttributeId,
          entity_logical_name AS EntityLogicalName,
          logical_name AS LogicalName,
          data_type AS DataType,
          is_required AS IsRequired,
          is_searchable AS IsSearchable,
          is_primary_name AS IsPrimaryName
        FROM AttributeMetadata
        WHERE entity_logical_name = @EntityLogicalName
      `);

    const attrMap = buildAttributeMap(attrs.recordset);
    const primaryIdAttribute = getPrimaryIdAttribute();
    const primaryIdColumn = primaryIdAttribute ? wrapIdentifier(primaryIdAttribute) : null;
    const ownerClause = getOwnerClause();
    const softDeleteClause = getSoftDeleteClause();

    if (!primaryIdAttribute || !primaryIdColumn) {
      return res.status(400).json({ message: "Primary id attribute not found" });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const pageSizeRaw = parseInt(req.query.pageSize, 10) || 50;
    const pageSize = Math.min(Math.max(pageSizeRaw, 1), 200);
    const offset = (page - 1) * pageSize;

    const allowedBaseOrder = new Set(["id", "created_on", "modified_on"]);
    let orderBy = String(req.query.orderBy || primaryIdAttribute).toLowerCase();
    if (!attrMap.has(orderBy) && !allowedBaseOrder.has(orderBy)) {
      return res.status(400).json({ message: "Invalid orderBy field" });
    }

    const orderByColumn = allowedBaseOrder.has(orderBy) ? `b.${orderBy}` : `e.${wrapIdentifier(orderBy)}`;
    if (!orderByColumn) {
      return res.status(400).json({ message: "Invalid orderBy field" });
    }

    const orderDir = String(req.query.orderDir || "ASC").toUpperCase() === "DESC" ? "DESC" : "ASC";

    const request = pool.request()
      .input("offset", offset)
      .input("pageSize", pageSize);

    if (ownerClause) {
      const crmUserId = await getCrmUserId(
        req.auth.sub,
        req.auth.preferred_username,
        {
          fullName: req.auth?.name || null,
          email: req.auth?.email || null,
        }
      );
      request.input("authUserId", crmUserId);
    }

    const parsedFilters = parseFilterString(req.query.filter);
    if (parsedFilters === null) {
      return res.status(400).json({ message: "Invalid filter format" });
    }

    const filterBuild = buildFilterConditions(attrMap, parsedFilters, request);
    if (filterBuild.error) {
      return res.status(400).json({ message: filterBuild.error });
    }

    const whereParts = [];
    if (ownerClause) {
      whereParts.push(ownerClause);
    }
    if (softDeleteClause) {
      whereParts.push(softDeleteClause);
    }
    if (filterBuild.conditions.length) {
      whereParts.push(...filterBuild.conditions);
    }

    const whereClause = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

    const result = await request.query(`
      SELECT COUNT(1) AS TotalCount
      FROM ${tableName} e
      JOIN BaseEntity b ON b.id = e.id
      ${whereClause};

      SELECT
        e.*,
        b.created_on,
        b.created_by,
        b.modified_on,
        b.modified_by,
        b.owner_id,
        b.state_code,
        b.status_code,
        b.version_number,
        b.owning_business_unit,
        b.is_deleted,
        b.deleted_on,
        b.deleted_by,
        b.tenant_id AS base_tenant_id,
        b.shard_id
      FROM ${tableName} e
      JOIN BaseEntity b ON b.id = e.id
      ${whereClause}
      ORDER BY ${orderByColumn} ${orderDir}
      OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;
    `);

    const totalCount = result.recordsets[0][0]?.TotalCount || 0;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;

    res.status(200).json({
      page,
      pageSize,
      totalCount,
      totalPages,
      data: result.recordsets[1] || [],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
};

exports.deleteEntity = async (req, res) => {
  const entityName = req.params.entityName.toLowerCase();
  const recordId = req.params.id;

  if (!isValidEntityName(entityName)) {
    return res.status(400).json({ message: "Invalid entity name" });
  }

  try {
    const pool = await poolPromise;

    const entityMeta = await pool.request()
      .input("LogicalName", entityName)
      .query(`
        SELECT entity_id AS EntityId,
               schema_name AS SchemaName,
               primary_name_attribute AS PrimaryNameAttribute
        FROM EntityMetadata
        WHERE logical_name = @LogicalName
      `);

    if (!entityMeta.recordset.length) {
      return res.status(404).json({ message: "Entity not found" });
    }

    const { SchemaName } = entityMeta.recordset[0];
    const tableName = wrapIdentifier(SchemaName);
    if (!tableName) {
      return res.status(400).json({ message: "Invalid entity schema" });
    }

    const primaryIdAttribute = getPrimaryIdAttribute();
    const primaryIdColumn = primaryIdAttribute ? wrapIdentifier(primaryIdAttribute) : null;
    const ownerClause = getOwnerClause();

    if (!primaryIdAttribute || !primaryIdColumn) {
      return res.status(400).json({ message: "Primary id attribute not found" });
    }

    const crmUserId = await getCrmUserId(
      req.auth.sub,
      req.auth.preferred_username,
      {
        fullName: req.auth?.name || null,
        email: req.auth?.email || null,
      }
    );

    const request = pool.request();
    request.input("recordId", recordId);

    if (ownerClause) {
      request.input("authUserId", crmUserId);
    }

    const whereParts = [`b.${primaryIdColumn} = @recordId`];
    if (ownerClause) {
      whereParts.push(ownerClause);
    }

    request.input("DeletedBy", crmUserId);

    const result = await request.query(`
      UPDATE b
      SET b.is_deleted = 1,
          b.deleted_on = SYSUTCDATETIME(),
          b.deleted_by = @DeletedBy
      FROM BaseEntity b
      JOIN ${tableName} e ON e.id = b.id
      WHERE ${whereParts.join(" AND ")}
        AND b.is_deleted = 0;
    `);

    if (result.rowsAffected[0] === 0) {
      return res.status(404).json({ message: "Record not found" });
    }

    await writeAudit(entityName, recordId, "delete", crmUserId);

    res.status(200).json({ message: "Record deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
};
