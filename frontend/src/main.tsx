import { StrictMode, Suspense, lazy, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource-variable/inter";
import "@/app/styles.css";
import { Layout, PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import { WalletProvider } from "@/features/wallet/WalletProvider";
import { TransactionProvider } from "@/features/wallet/TransactionProvider";
import { Home } from "@/pages/Home";
import { Explore } from "@/pages/Explore";
import { Report } from "@/pages/Report";
import { IssueDetails } from "@/pages/IssueDetails";
import { Audit } from "@/pages/Audit";

const Municipality = lazy(() => import("@/pages/Dashboards").then((module) => ({ default: module.Municipality })));
const Citizen = lazy(() => import("@/pages/Dashboards").then((module) => ({ default: module.Citizen })));
const TechnicalTeam = lazy(() => import("@/pages/Dashboards").then((module) => ({ default: module.TechnicalTeam })));
const ImportPage = lazy(() => import("@/features/import/ImportPage").then((module) => ({ default: module.ImportPage })));
const Administration = lazy(() => import("@/features/administration/Administration").then((module) => ({ default: module.Administration })));

function NavigationEffects() {
  const { pathname } = useLocation();
  useEffect(() => {
    const headings: Record<string, string> = {
      "/": "Vue d’ensemble", "/declarer": "Nouveau signalement", "/signalements": "Signalements",
      "/audit": "Registre d’audit", "/mes-signalements": "Mes signalements", "/municipalite": "Tableau municipal",
      "/municipalite/gestion": "Gestion des dossiers", "/municipalite/import": "Importer des signalements",
      "/equipe": "Interventions", "/administration": "Administration",
    };
    const heading = headings[pathname] ?? (pathname.startsWith("/signalements/") ? "Détail du signalement" : "Page introuvable");
    document.title = "CivicLedger — " + heading;
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function App() {
  return <><NavigationEffects /><Suspense fallback={<Loading label="Chargement de la page…" />}>
    <Routes><Route element={<Layout />}>
      <Route index element={<Home />} />
      <Route path="signalements" element={<Explore />} />
      <Route path="signalements/:id" element={<IssueDetails />} />
      <Route path="declarer" element={<Report />} />
      <Route path="audit" element={<Audit />} />
      <Route path="mes-signalements" element={<Citizen />} />
      <Route path="municipalite" element={<Municipality />} />
      <Route path="municipalite/gestion" element={<Explore management />} />
      <Route path="municipalite/import" element={<ImportPage />} />
      <Route path="equipe" element={<TechnicalTeam />} />
      <Route path="administration" element={<Administration />} />
      <Route path="*" element={<><PageHeader title="Page introuvable" /><section className="panel"><EmptyState title="Cette adresse ne correspond à aucune page"><Button variant="outline" asChild><Link to="/">Retour à l’accueil</Link></Button></EmptyState></section></>} />
    </Route></Routes>
  </Suspense></>;
}

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 6_000, refetchInterval: 15_000, retry: 1 } },
});
createRoot(document.getElementById("root")!).render(
  <StrictMode><QueryClientProvider client={client}><WalletProvider><TransactionProvider><BrowserRouter><App /></BrowserRouter></TransactionProvider></WalletProvider></QueryClientProvider></StrictMode>,
);
