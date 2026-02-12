const sql = require("mssql");

// const config = {
//   // user: process.env.DB_USER || "crm_user",
//   // password: process.env.DB_PASSWORD || "Crm@123",
//   // database: process.env.DB_NAME || "CrmPlatform",
//   // server: process.env.DB_SERVER || "localhost",
//   user: process.env.DB_USER || "test1",
//   password: process.env.DB_PASSWORD || "StrongPassword@123",
//   database: process.env.DB_NAME || "BluethinkCRM",
//   server: process.env.DB_SERVER || "192.168.1.22,1433",
  
//   options: {
//     encrypt: false,
//     trustServerCertificate: true,
//   },
// };

const config = {
  user: "test1",
  password: "StrongPassword@123",
  database: "BluethinkCRM",
  server: "192.168.1.22",   // 👈 ONLY IP OR HOSTNAME
  port: 1433,               // 👈 PORT IS SEPARATE
  options: {
    encrypt: false,
    trustServerCertificate: true
  }
};

const pool = new sql.ConnectionPool(config);
const poolPromise = pool.connect();

module.exports = { sql, poolPromise };


// user: process.env.DB_USER || "crm_user",
  // password: process.env.DB_PASSWORD || "Crm@123",
  // database: process.env.DB_NAME || "CrmPlatform",
  // server: process.env.DB_SERVER || "localhost",