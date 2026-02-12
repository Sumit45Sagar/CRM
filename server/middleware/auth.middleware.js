const { expressjwt: jwt } = require("express-jwt");
const jwksRsa = require("jwks-rsa");

module.exports = jwt({
  secret: jwksRsa.expressJwtSecret({
    cache: true,
    rateLimit: true,
    jwksRequestsPerMinute: 5,
    jwksUri:
      process.env.JWKS_URI ||
      "http://localhost:8080/realms/crm-platform/protocol/openid-connect/certs",
  }),
  audience: process.env.JWT_AUDIENCE || "crm-web",
  issuer:
    process.env.JWT_ISSUER ||
    "http://localhost:8080/realms/crm-platform",
  algorithms: ["RS256"],
});
