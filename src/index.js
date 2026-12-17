import { createApp } from "./app.mjs";

const PORT = process.env.PORT || 5555;
createApp().listen(PORT, () => {
  console.log(`ochestration_finance listening on :${PORT}`);
});
