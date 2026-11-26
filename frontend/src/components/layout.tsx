import { Activity, Blocks, ClipboardList, FileSpreadsheet, HardHat, House, LayoutDashboard, Menu, Plus, Radio, Search, ShieldCheck, Wallet, X } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useState, type ReactNode } from "react";
import { Button } from "./ui/button";
import { Alert, CopyValue } from "./ui/states";
import { useDeployment } from "@/hooks/queries";
import { useWallet } from "@/features/wallet/WalletProvider";
import { TransactionFeedback } from "@/features/wallet/TransactionProvider";
import { explainError } from "@/services/transaction-errors";

const publicLinks = [
  { path: "/", label: "Vue d’ensemble", icon: House },
  { path: "/signalements", label: "Signalements", icon: Search },
  { path: "/audit", label: "Registre d’audit", icon: Activity },
];
const roleLinks = [
  { path: "/mes-signalements", label: "Mes signalements", icon: ClipboardList },
  { path: "/municipalite", label: "Tableau municipal", icon: LayoutDashboard },
  { path: "/municipalite/gestion", label: "Gestion des dossiers", icon: ClipboardList },
  { path: "/municipalite/import", label: "Importer un fichier", icon: FileSpreadsheet },
  { path: "/equipe", label: "Interventions", icon: HardHat },
  { path: "/administration", label: "Administration", icon: ShieldCheck },
];

export function Layout() {
  const { pathname } = useLocation();
  const deployment = useDeployment();
  const wallet = useWallet();
  const [menu, setMenu] = useState(false);
  const [showWallet, setShowWallet] = useState(false);
  const workspace = roleLinks.filter((_, index) => [
    !!wallet.account, wallet.roles.municipality, wallet.roles.municipality, wallet.roles.municipality, wallet.roles.team, wallet.roles.admin,
  ][index]);

  const links = (entries: typeof publicLinks) => entries.map(({ path, label, icon: Icon }) =>
    <NavLink to={path} end onClick={() => setMenu(false)} className="sidebar-link" key={path}>
      <Icon size={18} aria-hidden="true" />{label}</NavLink>);
  const roleLabel = [wallet.roles.admin && "Administration", wallet.roles.municipality && "Municipalité", wallet.roles.team && "Équipe"].filter(Boolean).join(" · ");

  return <div className="app-shell">
    <a href="#contenu" className="skip-link">Aller au contenu</a>
    {menu && <button className="mobile-backdrop" onClick={() => setMenu(false)} aria-label="Fermer la navigation" />}
    <aside className={"sidebar " + (menu ? "sidebar-open" : "")}>
      <NavLink to="/" className="brand" onClick={() => setMenu(false)}>
        <span className="brand-icon"><Blocks size={23} strokeWidth={2.1} /></span>
        <span><strong>CivicLedger</strong><small>Registre urbain</small></span>
      </NavLink>
      <button className="icon-btn sidebar-close" aria-label="Fermer la navigation" onClick={() => setMenu(false)}><X size={20} /></button>
      <nav aria-label="Navigation principale">
        <p className="nav-label">PUBLIC</p>
        {links(publicLinks)}
        {workspace.length > 0 && <><p className="nav-label">ESPACE DE TRAVAIL</p>{links(workspace)}</>}
      </nav>
      <div className="sidebar-bottom">
        <Radio size={17} />
        <div><strong>Hardhat Local</strong><span>Réseau 31337</span></div>
        <span className={"network-dot " + (deployment.isSuccess ? "online" : "")} title={deployment.isSuccess ? "Contrat vérifié" : "Réseau indisponible"} />
      </div>
    </aside>
    <div className="app-body">
      <header className="topbar">
        <div className="top-location">
          <button type="button" className="icon-btn mobile-menu" onClick={() => setMenu(true)} aria-label="Ouvrir la navigation"><Menu size={22} /></button>
          <span>{[...publicLinks, ...roleLinks].find((link) => link.path === pathname)?.label ??
            (pathname === "/declarer" ? "Nouveau signalement" : pathname.startsWith("/signalements/") ? "Détail du signalement" : "CivicLedger")}</span>
        </div>
        <div className="top-actions">
          {pathname !== "/declarer" && <Button asChild size="sm" className="header-create"><NavLink aria-label="Nouveau signalement" to="/declarer"><Plus size={16} /><span>Nouveau signalement</span></NavLink></Button>}
          <div className="wallet-area">
            {wallet.account ? <>
              <Button size="sm" variant="outline" onClick={() => setShowWallet(!showWallet)} aria-expanded={showWallet}><Wallet size={16} /><span>{wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}</span></Button>
              {showWallet && <div className="wallet-popover">
                <strong>Portefeuille connecté</strong><CopyValue value={wallet.account} />
                <p>{wallet.roleLoading ? "Lecture des permissions…" : wallet.roleError ? "Permissions indisponibles" : roleLabel || "Citoyen"}</p>
                <Button size="sm" variant="outline" disabled={wallet.connecting} onClick={() => void wallet.connect()}>
                  {wallet.connecting ? "Sélection dans MetaMask…" : "Changer de compte"}
                </Button>
                <Button size="sm" variant="outline" disabled={wallet.connecting} onClick={() => { wallet.disconnect(); setShowWallet(false); }}>Déconnecter la session</Button>
              </div>}
            </> : <Button size="sm" variant="outline" disabled={wallet.connecting} onClick={() => void wallet.connect()}><Wallet size={16} /><span>{wallet.connecting ? "Connexion…" : "Connecter MetaMask"}</span></Button>}
          </div>
        </div>
      </header>
      <main id="contenu" className="content">
        {deployment.isError && <Alert tone="warning" action={<Button size="sm" variant="outline" disabled={deployment.isFetching} onClick={() => void deployment.refetch()}>Réessayer</Button>}>
          {explainError(deployment.error).message}</Alert>}
        {wallet.wrongNetwork && <Alert tone="warning" action={<Button size="sm" variant="outline" disabled={wallet.connecting} onClick={() => void wallet.switchNetwork()}>Sélectionner Hardhat Local</Button>}>Le portefeuille est sur un autre réseau. La consultation publique reste disponible.</Alert>}
        {wallet.error && <Alert tone="error">{wallet.error}</Alert>}
        <Outlet />
      </main>
      <footer className="app-footer"><span>CivicLedger · Projet universitaire</span><span>{deployment.isSuccess ? "Contrat vérifié sur Hardhat Local" : "Connexion au registre indisponible"}</span></footer>
    </div>
    <TransactionFeedback />
  </div>;
}

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="page-actions">{children}</div>}</div>;
}
