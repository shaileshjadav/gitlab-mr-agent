import "dotenv/config";

import express from "express";
import { serve } from "inngest/express";

import { apiRouter } from "./apis/routes/index.js";
import { inngest } from "./tools/inngest/client.js";
import { functions } from "./tools/inngest/functions/index.js";

const app = express();

app.use(express.json());

app.use("/api/inngest", serve({ client: inngest, functions }));
app.use("/api", apiRouter);

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
