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
 * domains. Older API versions return cap when the last begin hit the limit.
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
    /** True when the Begin response verified that the portal started the recovery. */
    confirmed: boolean;
    /** Started and in RECOVERY_STARTED for longer than the link may last. */
    linkMayHaveExpired: boolean;
  } | null;
  tracksCurrentRecovery: boolean;
  /** op-mgmt's completer is failing; completion may wait for Cloud Engineering. */
  completionDegraded: boolean;
  _links: {
    self: OnePasswordLink;
    /** Present only when eligible. */
    beginRecovery?: OnePasswordLink;
    /** Present only in RECOVERY_ACCEPTED, unprotected, with the latest request Started and confirmed. */
    completeRecovery?: OnePasswordLink;
  };
}

/**
 * /me carries the link only with onepassword/recover-own and op-mgmt
 * configured. href is undefined until /me loads and when the link is absent.
 * meFailed: /me could not be loaded, so whether the link exists is unknown.
 */
export function useOnePasswordLink() {
  const { data, isFetched, refetch } = useMe();
  const href: string | undefined = data?._links?.onePassword?.href;
  return { href, isFetched, meFailed: isFetched && !data, refetchMe: refetch };
}

const POLLED_STATES: OnePasswordState[] = [
  "RECOVERY_STARTED",
  "RECOVERY_ACCEPTED",
];

/**
 * Polls while a recovery is in progress or a request is settling, so the page
 * follows the job, and more slowly while op-mgmt is unavailable, so the page
 * recovers by itself.
 */
export const useMyOnePasswordAccount = createSsuLinkQuery<
  string | undefined,
  OnePasswordMe
>({
  queryKey: () => ["onepassword", "me"],
  linkHref: (href) => href,
  staleTime: 10_000,
  refetchInterval: (data) => {
    if (!data || data.eligibility.reason === "unavailable") return 30_000;
    const request = data.lastRequest;
    if (request?.status === "Started") {
      if (Date.now() - Date.parse(request.requestedAt) >= 60 * 60_000) {
        return request.linkMayHaveExpired ? 120_000 : 60_000;
      }
      return 15_000;
    }
    if (data.account && POLLED_STATES.includes(data.account.state)) {
      return 60_000;
    }
    return false;
  },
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
