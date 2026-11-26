import { useQuery } from "@tanstack/react-query";
import { getAudit, getHistory, getIssue, getIssues, getTeams, readDeployment } from "@/services/registry";

export function useDeployment() {
  return useQuery({ queryKey: ["deployment"], queryFn: readDeployment, refetchInterval: 12000, retry: false });
}

export function useIssues() {
  const { data: deployment, isError } = useDeployment();
  return useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "issues"],
    queryFn: () => getIssues(deployment!), enabled: !!deployment && !isError,
  });
}

export function useIssue(id?: bigint) {
  const { data: deployment, isError } = useDeployment();
  return useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "issue", String(id)],
    queryFn: () => getIssue(deployment!, id!), enabled: !!deployment && !isError && id !== undefined, retry: false,
  });
}

export function useTeams() {
  const { data: deployment, isError } = useDeployment();
  return useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "teams"],
    queryFn: () => getTeams(deployment!), enabled: !!deployment && !isError,
  });
}

export function useHistory(id?: bigint) {
  const { data: deployment, isError } = useDeployment();
  return useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "history", String(id)],
    queryFn: () => getHistory(deployment!, id!), enabled: !!deployment && !isError && id !== undefined,
  });
}

export function useAudit(enabled = true) {
  const { data: deployment, isError } = useDeployment();
  return useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "audit"],
    queryFn: () => getAudit(deployment!), enabled: enabled && !!deployment && !isError,
  });
}
