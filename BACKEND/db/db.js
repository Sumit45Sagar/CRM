const sql = require("mssql");

const config = {
  user: "crm_user",
  password: "Crm@123",
  database: "CrmPlatform",
  server: "localhost",
  options: {
    encrypt: false,
    trustServerCertificate: true,
  },
};

module.exports = {
  sql,
  poolPromise: new sql.ConnectionPool(config).connect(),
};
