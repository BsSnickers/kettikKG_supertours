import app from "./app.js";
import path from "path";
import express from "express";

const PORT = Number(process.env.PORT) || 3000;

// Serve static files in production
const distPath = path.resolve(process.cwd(), "dist");

// Serve static files
app.use(express.static(distPath));

// Fallback to index.html for SPA
app.get("*", (req, res) => {
  const indexPath = path.join(distPath, "index.html");
  res.sendFile(indexPath, (err) => {
    if (err) {
      console.error("Error sending index.html:", err);
      res.status(500).send(`Frontend build missing or index.html not found at ${indexPath}. Please ensure 'npm run build' was successful.`);
    }
  });
});

// Only listen if not on Vercel
if (process.env.NODE_ENV !== "production" || !process.env.VERCEL) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
