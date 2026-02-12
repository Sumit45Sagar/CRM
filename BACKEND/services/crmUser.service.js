async function getCrmUserId(pool, keycloakSub, username) {
  const result = await pool
    .request()
    .input("ExternalUserId", keycloakSub)
    .input("Username", username)
    .query(`
      IF NOT EXISTS (
        SELECT 1 FROM CrmUser WHERE ExternalUserId = @ExternalUserId
      )
      BEGIN
        INSERT INTO CrmUser (ExternalUserId, Username)
        VALUES (@ExternalUserId, @Username)
      END

      SELECT CrmUserId
      FROM CrmUser
      WHERE ExternalUserId = @ExternalUserId
    `);

  return result.recordset[0].CrmUserId;
}

module.exports = { getCrmUserId };
