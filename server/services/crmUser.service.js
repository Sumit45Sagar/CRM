const crypto = require("crypto");
const { poolPromise, sql } = require("../db/db");

function getEnvGuid(name) {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : null;
}

async function getCrmUserId(keycloakSub, username, profile = {}) {
  const pool = await poolPromise;

  if (!username) {
    throw new Error("Username is required to resolve SystemUser");
  }

  const existing = await pool
    .request()
    .input("Username", username)
    .query(`
      SELECT id
      FROM SystemUser
      WHERE username = @Username
    `);

  if (existing.recordset.length) {
    return existing.recordset[0].id;
  }

  const tenantId = getEnvGuid("DEFAULT_TENANT_ID");
  const owningBusinessUnit = getEnvGuid("DEFAULT_OWNING_BUSINESS_UNIT_ID") || null;
  const shardId = parseInt(process.env.DEFAULT_SHARD_ID, 10) || 1;

  if (!tenantId) {
    throw new Error("DEFAULT_TENANT_ID must be set to create SystemUser");
  }

  const tx = new sql.Transaction(pool);
  const newId = crypto.randomUUID();

  try {
    await tx.begin();

    const baseRequest = new sql.Request(tx);
    baseRequest
      .input("Id", newId)
      .input("CreatedBy", newId)
      .input("ModifiedBy", newId)
      .input("OwnerId", newId)
      .input("OwningBusinessUnit", owningBusinessUnit || newId)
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

    const userRequest = new sql.Request(tx);
    userRequest
      .input("Id", newId)
      .input("Username", username)
      .input("FullName", profile.fullName || null)
      .input("Email", profile.email || null);

    await userRequest.query(`
      INSERT INTO SystemUser (id, username, full_name, email)
      VALUES (@Id, @Username, @FullName, @Email)
    `);

    await tx.commit();

    return newId;
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

module.exports = { getCrmUserId };
