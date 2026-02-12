const express = require("express");
const cors = require("cors");
const keycloakJwt = require("./middleware/auth.middleware.js");
const { getCrmUserId } = require("./services/crmUser.service");
const { poolPromise, sql } = require("./db/db.js");

const app = express();
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ message: "Keycloak Public Endpoint" });
});

app.use(
  cors({
    origin: "http://localhost:3000",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"]
  })
);

app.get("/api/secure", keycloakJwt, (req, res) => {
  res.json({
    message: "Access granted",
    keycloakUserId: req.auth.sub,
    username: req.auth.preferred_username,
  });
});

app.post("/api/entities/:entityName", keycloakJwt, async (req, res) => {
  const entityName = req.params.entityName.toLowerCase();
  const payload = req.body;

  try {
    const pool = await poolPromise;

    /* 1️⃣ Load Entity Metadata */
    const entityResult = await pool
      .request()
      .input("LogicalName", entityName)
      .query(`
        SELECT EntityId, SchemaName
        FROM EntityMetadata
        WHERE LogicalName = @LogicalName AND IsActive = 1
      `);

    if (entityResult.recordset.length === 0) {
      return res.status(404).json({ message: "Entity not found" });
    }

    const { EntityId, SchemaName } = entityResult.recordset[0];

    /* 2️⃣ Load Attribute Metadata */
    const attrResult = await pool
      .request()
      .input("EntityId", EntityId)
      .query(`
        SELECT LogicalName, DataType, IsRequired
        FROM AttributeMetadata
        WHERE EntityId = @EntityId
      `);

    /* 3️⃣ Validate Required Fields */
    for (const attr of attrResult.recordset) {
      if (attr.IsRequired && payload[attr.LogicalName] == null) {
        return res.status(400).json({
          message: `Missing required field: ${attr.LogicalName}`,
        });
      }
    }

    /* 4️⃣ Resolve CRM User */
    const crmUserId = await getCrmUserId(
      pool,
      req.auth.sub,
      req.auth.preferred_username
    );

    /* 5️⃣ Build Dynamic INSERT */
    const columns = [];
    const values = [];
    const request = pool.request();

    for (const attr of attrResult.recordset) {
      if (payload[attr.LogicalName] !== undefined) {
        columns.push(attr.LogicalName);
        values.push(`@${attr.LogicalName}`);
        request.input(attr.LogicalName, payload[attr.LogicalName]);
      }
    }

    columns.push("OwnerId", "CreatedBy");
    values.push("@OwnerId", "@CreatedBy");

    request.input("OwnerId", crmUserId);
    request.input("CreatedBy", crmUserId);

    const insertSql = `
      INSERT INTO ${SchemaName} (${columns.join(", ")})
      OUTPUT INSERTED.${SchemaName}Id
      VALUES (${values.join(", ")})
    `;

    const insertResult = await request.query(insertSql);
    const recordId = insertResult.recordset[0][`${SchemaName}Id`];

    /* 6️⃣ Audit Log */
    await pool
      .request()
      .input("EntityName", entityName)
      .input("RecordId", recordId)
      .input("Action", "create")
      .input("PerformedBy", crmUserId)
      .query(`
        INSERT INTO AuditLog (EntityName, RecordId, Action, PerformedBy)
        VALUES (@EntityName, @RecordId, @Action, @PerformedBy)
      `);

    res.status(201).json({
      message: "Record created",
      entity: entityName,
      id: recordId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
});

app.patch(
  "/api/entities/:entityName/:id",
  keycloakJwt,
  async (req, res) => {
    const entityName = req.params.entityName.toLowerCase();
    const recordId = req.params.id;
    const payload = req.body;

    if (!payload || Object.keys(payload).length === 0) {
      return res.status(400).json({ message: "No fields to update" });
    }

    try {
      const pool = await poolPromise;

      /* 1️⃣ Load Entity Metadata */
      const entityResult = await pool
        .request()
        .input("LogicalName", entityName)
        .query(`
          SELECT EntityId, SchemaName
          FROM EntityMetadata
          WHERE LogicalName = @LogicalName AND IsActive = 1
        `);

      if (entityResult.recordset.length === 0) {
        return res.status(404).json({ message: "Entity not found" });
      }

      const { EntityId, SchemaName } = entityResult.recordset[0];

      /* 2️⃣ Load Attribute Metadata */
      const attrResult = await pool
        .request()
        .input("EntityId", EntityId)
        .query(`
          SELECT LogicalName
          FROM AttributeMetadata
          WHERE EntityId = @EntityId
        `);

      const allowedFields = attrResult.recordset.map(
        (a) => a.LogicalName
      );

      /* 3️⃣ Validate Payload Fields */
      for (const field of Object.keys(payload)) {
        if (!allowedFields.includes(field)) {
          return res.status(400).json({
            message: `Invalid field for ${entityName}: ${field}`,
          });
        }
      }

      /* 4️⃣ Resolve CRM User */
      const crmUserId = await getCrmUserId(
        pool,
        req.auth.sub,
        req.auth.preferred_username
      );

      /* 5️⃣ Check Record Exists */
      const existsResult = await pool
        .request()
        .input("Id", recordId)
        .query(`
          SELECT 1 FROM ${SchemaName}
          WHERE ${SchemaName}Id = @Id
        `);

      if (existsResult.recordset.length === 0) {
        return res.status(404).json({ message: "Record not found" });
      }

      /* 6️⃣ Build Dynamic UPDATE */
      const sets = [];
      const request = pool.request();

      for (const field of Object.keys(payload)) {
        sets.push(`${field} = @${field}`);
        request.input(field, payload[field]);
      }

      request.input("Id", recordId);

      const updateSql = `
        UPDATE ${SchemaName}
        SET ${sets.join(", ")}
        WHERE ${SchemaName}Id = @Id
      `;

      await request.query(updateSql);

      /* 7️⃣ Audit Log */
      await pool
        .request()
        .input("EntityName", entityName)
        .input("RecordId", recordId)
        .input("Action", "update")
        .input("PerformedBy", crmUserId)
        .query(`
          INSERT INTO AuditLog (EntityName, RecordId, Action, PerformedBy)
          VALUES (@EntityName, @RecordId, @Action, @PerformedBy)
        `);

      res.json({
        message: "Record updated",
        entity: entityName,
        id: recordId,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Internal server error" });
    }
  }
);


app.listen(4000, () =>
  console.log("CRM's API running on http://localhost:4000")
);
