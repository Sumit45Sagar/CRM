const { sql, poolPromise } = require("../db/db");
const { writeAudit } = require("./audit.service");

function isSafeIdentifier(name) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

function sqlType(type) {
  const normalized = String(type || "").trim().toLowerCase();
  const allowed = new Set([
    "nvarchar",
    "nvarchar(255)",
    "nvarchar(max)",
    "int",
    "bigint",
    "decimal(18,2)",
    "datetime2",
    "bit",
    "uniqueidentifier",
    "optionset",
  ]);

  if (!allowed.has(normalized)) {
    if (normalized.startsWith("lookup:")) {
      return "UNIQUEIDENTIFIER";
    }
    throw new Error(`Invalid SQL type: ${type}`);
  }

  if (normalized === "nvarchar") {
    return "NVARCHAR(255)";
  }

  if (normalized === "optionset") {
    return "INT";
  }

  return normalized.toUpperCase();
}

exports.createEntity = async (req, res) => {
  const {
    logicalName,
    schemaName,
    primaryNameAttribute,
    attributes,
    isAuditingEnabled = true,
    isSecurityEnabled = true
  } = req.body;

  if (!logicalName || !schemaName || !primaryNameAttribute || !Array.isArray(attributes)) {
    return res.status(400).json({ message: "Invalid entity definition" });
  }

  if (!isSafeIdentifier(logicalName) || !isSafeIdentifier(schemaName)) {
    return res.status(400).json({ message: "Invalid naming convention" });
  }

  if (!isSafeIdentifier(primaryNameAttribute)) {
    return res.status(400).json({ message: "Invalid primary name attribute" });
  }

  if (!attributes.length) {
    return res.status(400).json({ message: "At least one attribute required" });
  }

  const pool = await poolPromise;
  const tx = new sql.Transaction(pool);

  try {
    await tx.begin();

    /* 1️⃣ Ensure entity does not exist */
    const exists = await tx.request()
      .input("LogicalName", logicalName)
      .query(`
        SELECT 1 FROM EntityMetadata WHERE logical_name = @LogicalName
      `);

    if (exists.recordset.length) {
      throw new Error("Entity already exists");
    }

    /* 2️⃣ Insert EntityMetadata */
    await tx.request()
      .input("LogicalName", logicalName)
      .input("SchemaName", schemaName)
      .input("PrimaryNameAttribute", primaryNameAttribute)
      .input("IsAuditingEnabled", isAuditingEnabled ? 1 : 0)
      .input("IsSecurityEnabled", isSecurityEnabled ? 1 : 0)
      .query(`
        INSERT INTO EntityMetadata (
          logical_name,
          schema_name,
          primary_name_attribute,
          is_auditing_enabled,
          is_security_enabled
        )
        VALUES (
          @LogicalName,
          @SchemaName,
          @PrimaryNameAttribute,
          @IsAuditingEnabled,
          @IsSecurityEnabled
        )
      `);

    /* 3️⃣ Create physical table */
    const columns = [
      `[id] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY`
    ];

    columns.push(`[tenant_id] UNIQUEIDENTIFIER NOT NULL`);

    for (const attr of attributes) {
      if (!isSafeIdentifier(attr.logicalName)) {
        throw new Error(`Invalid attribute name: ${attr.logicalName}`);
      }

      columns.push(
        `[${attr.logicalName}] ${sqlType(attr.dataType)} ${attr.isRequired ? "NOT NULL" : "NULL"}`
      );
    }

    await tx.request().query(`
      CREATE TABLE [${schemaName}] (
        ${columns.join(",")},
        CONSTRAINT FK_${schemaName}_BaseEntity FOREIGN KEY (id) REFERENCES BaseEntity(id) ON DELETE CASCADE
      )
    `);

    /* 4️⃣ Insert AttributeMetadata */
    for (const attr of attributes) {
      await tx.request()
        .input("EntityLogicalName", logicalName)
        .input("LogicalName", attr.logicalName)
        .input("DataType", attr.dataType)
        .input("IsRequired", attr.isRequired ? 1 : 0)
        .input("IsSearchable", attr.isSearchable ? 1 : 0)
        .input("IsPrimaryName", attr.isPrimaryName ? 1 : 0)
        .input("CalculationExpression", attr.calculationExpression || null)
        .input("CalculationType", attr.calculationType || null)
        .query(`
          INSERT INTO AttributeMetadata (
            entity_logical_name,
            logical_name,
            data_type,
            is_required,
            is_searchable,
            is_primary_name,
            calculation_expression,
            calculation_type
          )
          VALUES (
            @EntityLogicalName,
            @LogicalName,
            @DataType,
            @IsRequired,
            @IsSearchable,
            @IsPrimaryName,
            @CalculationExpression,
            @CalculationType
          )
        `);
    }

    await tx.commit();

    await writeAudit(logicalName, null, "create-entity", req.auth?.sub || null);

    res.status(201).json({
      message: "Custom entity created successfully",
      entity: logicalName
    });

  } catch (err) {
    await tx.rollback();
    console.error(err);
    res.status(400).json({ message: err.message });
  }
};
