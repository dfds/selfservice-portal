import { createSsuLinkQuery, createSsuMutation } from "../queryFactory";
import { useMe } from "./me";

/** 1Password's user state. Other values include SUSPENDED and TRANSFER_PENDING. */
export type OnePasswordState =
  | "ACTIVE"
  | "RECOVERY_STARTED"
  | "RECOVERY_ACCEPTED"
  | (string & {});

/**
 * not-found also covers service principals and addresses outside the DFDS
 * domains. cap: op-mgmt's hourly cap refused the caller's last begin.
 */
export type OnePasswordIneligibility =
  | "not-found"
  | "protected"
  | "state"
  | "cap"
  | "unavailable";

export type OnePasswordRequestStatus =
  | "Started"
  | "Completed"
  | "Closed"
  | "Expired"
  | "Failed";

interface OnePasswordLink {
  href: string;
  rel: string;
  allow: string[];
}

export interface OnePasswordMe {
  /** Null for not-found and unavailable. */
  account: { email: string; name: string; state: OnePasswordState } | null;
  eligibility: {
    eligible: boolean;
    reason: OnePasswordIneligibility | null;
  };
  /** The caller's latest portal request, whatever its status. */
  lastRequest: {
    requestedAt: string;
    status: OnePasswordRequestStatus;
    completedAt: string | null;
  } | null;
  /** op-mgmt's completer is failing; completion may wait for Cloud Engineering. */
  completionDegraded: boolean;
  _links: {
    self: OnePasswordLink;
    /** Present only when eligible. */
    beginRecovery?: OnePasswordLink;
    /** Present only in RECOVERY_ACCEPTED with the latest request Started. */
    completeRecovery?: OnePasswordLink;
  };
}

/**
 * /me carries the link only with onepassword/recover-own and op-mgmt
 * configured. href is undefined until /me loads and when the link is absent.
 */
export function useOnePasswordLink() {
  const { data, isFetched } = useMe();
  const href: string | undefined = data?._links?.onePassword?.href;
  return { href, isFetched };
}

const POLLED_STATES: OnePasswordState[] = [
  "RECOVERY_STARTED",
  "RECOVERY_ACCEPTED",
];

/** Polls while a recovery is in progress, so the page follows the job. */
export const useMyOnePasswordAccount = createSsuLinkQuery<
  string | undefined,
  OnePasswordMe
>({
  queryKey: () => ["onepassword", "me"],
  linkHref: (href) => href,
  staleTime: 10_000,
  refetchInterval: (data) =>
    data?.account && POLLED_STATES.includes(data.account.state)
      ? 15_000
      : false,
});

export const useBeginOnePasswordRecovery = createSsuMutation<{
  account: OnePasswordMe;
}>({
  method: "POST",
  urlSegments: (data) => [data.account._links.beginRecovery!.href],
  payload: () => null,
});

/** Can take a few minutes: op-mgmt's completer signs in to 1Password's web client. */
export const useFinishOnePasswordRecovery = createSsuMutation<{
  account: OnePasswordMe;
}>({
  method: "POST",
  urlSegments: (data) => [data.account._links.completeRecovery!.href],
  payload: () => null,
});
