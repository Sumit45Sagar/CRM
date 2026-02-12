module.exports = function requireAdmin(req, res, next) {
  const roles =
    req.auth?.realm_access?.roles ||
    req.auth?.resource_access?.["crm-api"]?.roles ||
    [];

  if (!roles.includes("SystemAdmin")) {
    return res.status(403).json({ message: "Admin access required" });
  }

  next();
};

