import React from "react";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./store/AuthContext";
import { BeneficiaryProvider } from "./store/BeneficiaryContext";
import { AppRoutes } from "./routes/AppRoutes";

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <BeneficiaryProvider>
          <AppRoutes />
        </BeneficiaryProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
