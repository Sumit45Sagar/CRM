const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth.middleware");
const requireAdmin = require("../middleware/admin.middleware");
const metadataService = require("../services/metadata.service");

router.post("/entities", auth, requireAdmin, metadataService.createEntity);

module.exports = router;
