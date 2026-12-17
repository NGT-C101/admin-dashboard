const Module = require("module");
const orig = Module._load;
Module._load = function (req, ...rest) { if (req === "server-only") return {}; return orig.call(this, req, ...rest); };
