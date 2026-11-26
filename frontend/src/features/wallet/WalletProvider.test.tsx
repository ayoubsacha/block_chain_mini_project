import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publicPermissions } from "@/types/registry";
import { getPermissions } from "@/services/registry";
import { useWallet, WalletProvider } from "./WalletProvider";

vi.mock("@/hooks/queries", () => {
  const deployment = { address: "0x5FbDB2315678afecb367f032d93F642f64180aa3", abi: [], deploymentBlockHash: "test-deployment" };
  return { useDeployment: () => ({ data: deployment, isError: false }) };
});
vi.mock("@/services/registry", () => ({ getPermissions: vi.fn() }));

const admin = "0x2546BcD3c84621e976D8185a91A922aE77ECEc30";
const municipality = "0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199";

function setup(initialAccounts: string[]) {
  const events = new Map<string, (accounts?: string[]) => void>();
  let authorized = initialAccounts;
  let selected = authorized[0] ?? admin;
  let rejectSelection = false;
  const request = vi.fn(async ({ method }: { method: string }) => {
    if (method === "eth_chainId") return "0x7a69";
    if (method === "eth_accounts") return authorized;
    if (method === "eth_requestAccounts") {
      if (!authorized.length) authorized = [selected];
      return authorized;
    }
    if (method === "wallet_requestPermissions") {
      if (rejectSelection) throw Object.assign(new Error("Rejected"), { code: 4001 });
      authorized = [selected];
      return [{ parentCapability: "eth_accounts" }];
    }
    throw new Error("Unexpected wallet call: " + method);
  });
  vi.stubGlobal("ethereum", {
    request,
    isMetaMask: true,
    on: (event: string, listener: (accounts?: string[]) => void) => events.set(event, listener),
    removeListener: (event: string) => events.delete(event),
  });
  vi.mocked(getPermissions).mockImplementation(async (_, address) => ({
    ...publicPermissions, admin: address === admin, municipality: address === municipality,
  }));

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(useWallet, {
    wrapper: ({ children }: PropsWithChildren) => <QueryClientProvider client={client}><WalletProvider>{children}</WalletProvider></QueryClientProvider>,
  });
  return {
    result,
    request,
    select: (address: string) => { selected = address; },
    rejectSelection: () => { rejectSelection = true; },
    authorize: (addresses: string[], notify = false) => {
      authorized = addresses;
      if (notify) events.get("accountsChanged")?.(addresses);
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Sélection du compte MetaMask", () => {
  it("connects normally on the first visit and asks MetaMask to reselect after reconnecting", async () => {
    const { result, request, select } = setup([]);
    await act(() => result.current.connect());
    expect(request).toHaveBeenCalledWith({ method: "eth_requestAccounts" });
    await waitFor(() => expect(result.current.roles.admin).toBe(true));

    act(() => result.current.disconnect());
    select(municipality);
    await act(() => result.current.connect());

    expect(request).toHaveBeenCalledWith({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
    expect(result.current.account).toBe(municipality);
    await waitFor(() => expect(result.current.roles).toEqual({ admin: false, municipality: true, team: false }));
  });

  it("refreshes contract permissions on a native account switch or return to the app", async () => {
    const { result, authorize } = setup([admin]);
    await act(() => result.current.connect());
    await waitFor(() => expect(result.current.roles.admin).toBe(true));

    act(() => authorize([municipality, admin], true));
    await waitFor(() => expect(result.current.roles).toEqual({ admin: false, municipality: true, team: false }));

    authorize([admin, municipality]);
    act(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(result.current.account).toBe(admin));
    await waitFor(() => expect(result.current.roles.admin).toBe(true));
  });

  it("keeps the active account after a cancellation and rejects a signer for a stale account", async () => {
    const { result, authorize, rejectSelection } = setup([admin]);
    await act(() => result.current.connect());
    await waitFor(() => expect(result.current.roles.admin).toBe(true));

    rejectSelection();
    await act(() => result.current.connect());
    expect(result.current.error).toContain("annulée");
    expect(result.current.account).toBe(admin);

    authorize([municipality]);
    await expect(result.current.writeRegistry()).rejects.toThrow("Le compte MetaMask a changé");
  });
});
