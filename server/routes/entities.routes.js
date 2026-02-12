const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth.middleware");
const entityService = require("../services/entity.service");

router.post("/:entityName", auth, entityService.createEntity);
router.patch("/:entityName/:id", auth, entityService.updateEntity);
router.get("/:entityName/:id", auth, entityService.getEntity);
router.get("/:entityName", auth, entityService.listEntities);
router.delete("/:entityName/:id", auth, entityService.deleteEntity);

module.exports = router;
