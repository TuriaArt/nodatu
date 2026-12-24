import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { DetachedPreview } from "./components/DetachedPreview";

const isDetachedPreview =
  (window as { __NODATU_PREVIEW__?: boolean }).__NODATU_PREVIEW__ === true ||
  new URLSearchParams(window.location.search).get("preview") === "1";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isDetachedPreview ? <DetachedPreview /> : <App />}
  </StrictMode>
);
