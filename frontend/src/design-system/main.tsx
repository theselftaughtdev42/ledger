// Ledger design system page. Dev only: open /design-system.html on the Vite dev server (`make design`).
// Everything here is read from the code at runtime: tokens from tokens.css, components from the app.
import React from "react";
import ReactDOM from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import "../tokens.css";
import "../styles.css";
import "./page.css";
import DesignSystem from "./DesignSystem";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* WinnerScreen links home; a memory router keeps those links inside this page. */}
    <MemoryRouter>
      <DesignSystem />
    </MemoryRouter>
  </React.StrictMode>,
);
