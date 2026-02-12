const { poolPromise } = require("../db/db");

async function writeAudit(entityName, recordId, action, performedBy) {
  const pool = await poolPromise;

  await pool
    .request()
    .input("EntityName", entityName)
    .input("RecordId", recordId)
    .input("Action", action)
    .input("ChangedBy", performedBy)
    .query(`
      INSERT INTO AuditLog (entity_name, record_id, action, changed_by)
      VALUES (@EntityName, @RecordId, @Action, @ChangedBy)
    `);
}

module.exports = { writeAudit };
