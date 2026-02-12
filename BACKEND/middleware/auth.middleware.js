const { expressjwt: jwt } = require("express-jwt");
const jwksRsa = require("jwks-rsa");

const keycloakJwt = jwt({
  secret: jwksRsa.expressJwtSecret({
    cache: true,
    rateLimit: true,
    jwksRequestsPerMinute: 5,
    jwksUri:
      "http://localhost:8080/realms/crm-platform/protocol/openid-connect/certs",
  }),
  issuer: "http://localhost:8080/realms/crm-platform",
  algorithms: ["RS256"],
});

module.exports = keycloakJwt;


// const { expressjwt: jwt } = require("express-jwt");
// const jwksRsa = require("jwks-rsa");

// const keycloakJwt = jwt({
//   secret: jwksRsa.expressJwtSecret({
//     cache: true,
//     rateLimit: true,
//     jwksRequestsPerMinute: 5,
//     jwksUri:
//       "http://localhost:8080/realms/crm-platform/protocol/openid-connect/certs",
//   }),
//   audience: "crm-web",
//   issuer: "http://localhost:8080/realms/crm-platform",
//   algorithms: ["RS256"],
// });

// module.exports = keycloakJwt;
