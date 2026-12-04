import React from "react";
import { BrowserRouter } from "react-router-dom";
import { StaffAuthProvider } from "./store/StaffAuthContext";
import { PortalRoutes } from "./routes/PortalRoutes";

export function App() {
  return (
    <BrowserRouter>
      <StaffAuthProvider>
        <PortalRoutes />
      </StaffAuthProvider>
    </BrowserRouter>
  );
}

export default App;
