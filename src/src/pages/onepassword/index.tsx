import React from "react";
import { ExternalLink } from "lucide-react";
import {
  useBeginOnePasswordRecovery,
  useFinishOnePasswordRecovery,
  useMyOnePasswordAccount,
  useOnePasswordLink,
  type OnePasswordMe,
} from "@/state/remote/queries/onepassword";
import { useConfirmAction } from "@/hooks/useConfirmAction";
import { useMutationToast } from "@/hooks/useMutationToast";
import { queryClient } from "@/state/remote/client";
import { useRybbit } from "@/RybbitContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InfoAlert } from "@/components/ui/InfoAlert";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

const QUERY_KEY = ["onepassword", "me"];
const SIGN_IN_URL = "https://dfds.1password.com/signin";
const SUPPORT_CHANNEL_URL = "slack://dfds.slack.com/archives/C9948TVRC";
/** How long the "done" message replaces the start button after a completion. */
const DONE_FOR_MS = 60 * 60_000;

function fmtTime(ts: string): string {
  return new Date(ts).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function SupportLink() {
  return (
    <a
      href={SUPPORT_CHANNEL_URL}
      className="text-action hover:underline font-mono text-[0.75rem]"
    >
      #dev-peer-support
    </a>
  );
}

function Header() {
  return (
    <div className="mb-6 animate-fade-up">
      <div className="font-mono text-[0.6875rem] font-semibold tracking-[0.15em] uppercase text-action mb-1.5">
        {"// 1Password"}
      </div>
      <h1 className="font-mono text-[1.75rem] font-bold leading-[1.2] tracking-[-0.02em] text-primary">
        Account recovery
      </h1>
      <p className="text-description mt-1.5">
        Recover your 1Password account if you have lost your password or Secret
        Key.
      </p>
    </div>
  );
}

const STATE_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  RECOVERY_STARTED: "Recovery started",
  RECOVERY_ACCEPTED: "Recovery accepted",
  SUSPENDED: "Suspended",
};

/** The dot pulses while a recovery is in progress. */
function StateIndicator({ state }: { state: string }) {
  const busy = state.startsWith("RECOVERY_");
  const color =
    state === "ACTIVE"
      ? "var(--color-success)"
      : busy
      ? "var(--color-warning)"
      : state === "SUSPENDED"
      ? "var(--color-error)"
      : "var(--color-text-muted)";
  const label =
    STATE_LABEL[state] ??
    state.charAt(0) + state.slice(1).toLowerCase().replace(/_/g, " ");
  return (
    <span className="inline-flex items-center gap-2 text-primary">
      <span className="relative flex size-2">
        {busy && (
          <span
            className="absolute inline-flex size-full rounded-full opacity-60 animate-ping"
            style={{ background: color }}
          />
        )}
        <span
          className="relative inline-flex size-2 rounded-full"
          style={{ background: color }}
        />
      </span>
      {label}
    </span>
  );
}

function AccountCard({ account }: { account: OnePasswordMe["account"] }) {
  if (!account) return null;
  return (
    <Card>
      <CardContent className="p-4">
        <SectionLabel as="h2" className="mb-3 block">
          Your 1Password account
        </SectionLabel>
        <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.8125rem] items-center">
          <span className="text-muted">Name</span>
          <span className="text-primary">{account.name || "Unknown"}</span>
          <span className="text-muted">Email</span>
          <span className="text-primary break-all">{account.email}</span>
          <span className="text-muted">State</span>
          <span>
            <StateIndicator state={account.state} />
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function StepCard({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <SectionLabel as="h2" className="mb-3 block">
          {title}
        </SectionLabel>
        <div className="text-description space-y-2">{children}</div>
        {actions && (
          <div className="flex items-center gap-3 flex-wrap mt-4">
            {actions}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DegradedNote({ me }: { me: OnePasswordMe }) {
  if (!me.completionDegraded) return null;
  return (
    <InfoAlert variant="warning">
      Automatic completion may be delayed. Ask in <SupportLink /> if you need
      help.
    </InfoAlert>
  );
}

function LastRequestNote({ me }: { me: OnePasswordMe }) {
  switch (me.lastRequest?.status) {
    case "Closed":
      return (
        <InfoAlert variant="info">
          The portal stopped tracking your last recovery after your 1Password
          account changed. Start a new one if you still need it.
        </InfoAlert>
      );
    case "Failed":
      return (
        <InfoAlert variant="warning">
          Your last recovery, requested {fmtTime(me.lastRequest.requestedAt)},
          failed. Start a new one, or ask in <SupportLink />.
        </InfoAlert>
      );
    default:
      return null;
  }
}

function rateLimitResponse(error: unknown): Response | undefined {
  if (
    error instanceof Error &&
    "data" in error &&
    error.data instanceof Response &&
    error.data.status === 429
  ) {
    return error.data;
  }
}

function StartCard({ me }: { me: OnePasswordMe }) {
  const { trackEvent } = useRybbit();
  const [rateLimit, setRateLimit] = React.useState<{
    retryAt: number | null;
  } | null>(null);
  const begin = useBeginOnePasswordRecovery();
  React.useEffect(() => {
    if (rateLimit?.retryAt == null) return;
    const timer = window.setTimeout(
      () => setRateLimit(null),
      rateLimit.retryAt - Date.now(),
    );
    return () => window.clearTimeout(timer);
  }, [rateLimit]);

  const confirm = useConfirmAction({
    mutation: begin,
    buildPayload: (account: OnePasswordMe) => ({ account }),
    invalidateKeys: [QUERY_KEY],
    successMessage: (data: OnePasswordMe) =>
      data.lastRequest?.confirmed === false
        ? "The portal could not confirm recovery started. Check your inbox."
        : "Recovery started. Check your inbox.",
    errorMessage: (error) =>
      rateLimitResponse(error) ? null : "Could not start the recovery",
    onSuccess: (data) => {
      setRateLimit(null);
      queryClient.setQueryData(QUERY_KEY, data);
      trackEvent("onepassword:recovery:begin");
    },
    onError: (error) => {
      confirm.setTarget(null);
      const refusal = rateLimitResponse(error);
      if (refusal) {
        const seconds = Number(refusal.headers.get("Retry-After"));
        setRateLimit({
          retryAt:
            Number.isSafeInteger(seconds) && seconds > 0
              ? Date.now() + seconds * 1000
              : null,
        });
        return;
      }
      setRateLimit(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  return (
    <>
      {rateLimit && (
        <InfoAlert variant="warning" role="alert">
          Too many recoveries have started recently.{" "}
          {rateLimit.retryAt === null
            ? "Try again later."
            : `The next slot is expected at ${new Date(
                rateLimit.retryAt,
              ).toLocaleTimeString(undefined, { timeStyle: "medium" })}.`}
        </InfoAlert>
      )}
      <StepCard
        title="Recover your account"
        actions={
          <Button variant="action" onClick={() => confirm.setTarget(me)}>
            Start recovery
          </Button>
        }
      >
        <p>
          1Password emails you a link to set up your account again, with a new
          password and a new Secret Key. Your vaults and items stay as they are.
        </p>
      </StepCard>
      <ConfirmDialog
        {...confirm.dialogProps}
        title="Start 1Password recovery?"
        description={
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              You are signed out of 1Password on every device straight away.
            </li>
            <li>
              1Password sends an email to{" "}
              <strong className="text-primary">{me.account?.email}</strong> with
              a link to recover your account.
            </li>
            <li>
              You choose a new password and get a new Secret Key. Two-factor
              authentication is reset, so set it up again afterwards.
            </li>
            <li>
              Signing in with your old password before you finish cancels the
              recovery.
            </li>
          </ul>
        }
        confirmLabel="Start recovery"
        confirmLoadingLabel="Starting…"
        confirmVariant="destructive"
      />
    </>
  );
}

function InboxCard({ me }: { me: OnePasswordMe }) {
  return (
    <StepCard title="Check your inbox">
      <p>
        {me.lastRequest && (
          <>
            You started the recovery on {fmtTime(me.lastRequest.requestedAt)}.{" "}
          </>
        )}
        1Password sent an email to{" "}
        <strong className="text-primary">{me.account?.email}</strong>. Open the
        link in it, choose your new password and save your new Secret Key.
      </p>
      <p>
        The portal finishes the recovery once you are done. This page updates by
        itself.
      </p>
      {me.lastRequest?.linkMayHaveExpired && (
        <p>
          This recovery started more than a week ago. If the link in the email
          no longer works, ask in <SupportLink /> for a new one.
        </p>
      )}
    </StepCard>
  );
}

/** A Started request while 1Password still shows the account ACTIVE. */
function PendingCard() {
  return (
    <StepCard title="Checking your recovery">
      <p>
        The portal is checking your account status. If you received a recovery
        email from 1Password, follow the instructions in it.
      </p>
    </StepCard>
  );
}

/** A recovery in progress that the portal can't finish. */
function OutsideRecoveryAlert({ me }: { me: OnePasswordMe }) {
  const accepted = me.account?.state === "RECOVERY_ACCEPTED";
  if (me.eligibility.reason === "protected") {
    return (
      <InfoAlert variant="info">
        <p className="font-semibold mb-1">
          An administrator has to finish this
        </p>
        <p>
          Your account is now in a protected 1Password group, so the portal
          can't finish the recovery. Ask in <SupportLink /> and Cloud
          Engineering will finish it.
        </p>
      </InfoAlert>
    );
  }
  return (
    <InfoAlert variant="info">
      <p className="font-semibold mb-1">An administrator has to finish this</p>
      <p>
        {accepted
          ? "You have set your new password, but the portal can't finish this recovery. "
          : "A recovery of your account is in progress, but the portal can't finish it. "}
        Either a 1Password administrator started it, or the portal couldn't
        confirm that it did.{" "}
        {accepted ? "Ask in " : "Follow the email from 1Password, then ask in "}
        <SupportLink /> so an administrator can finish it.
      </p>
    </InfoAlert>
  );
}

function FinishingCard({ me }: { me: OnePasswordMe }) {
  const { trackEvent } = useRybbit();
  const finish = useFinishOnePasswordRecovery();
  const fire = useMutationToast(finish, {
    invalidateKeys: [QUERY_KEY],
    successMessage: "Recovery finished",
    errorMessage: "Could not confirm completion",
    onSuccess: (data) => {
      queryClient.setQueryData(QUERY_KEY, data);
      trackEvent("onepassword:recovery:finish");
    },
    onError: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });

  return (
    <StepCard
      title="Finishing your recovery"
      actions={
        me._links.completeRecovery && (
          <>
            <Button
              variant="action"
              disabled={finish.isPending}
              onClick={() => fire({ account: me })}
            >
              {finish.isPending && <Spinner size="sm" />}
              {finish.isPending ? "Finishing…" : "Finish recovery"}
            </Button>
            {finish.isPending && (
              <span className="text-[0.75rem] text-secondary">
                This can take a few minutes.
              </span>
            )}
          </>
        )
      }
    >
      <p>
        You have set your new password. The portal will try to finish your
        recovery automatically. You can also choose Finish recovery.
      </p>
    </StepCard>
  );
}

function DoneAlert() {
  return (
    <InfoAlert variant="success">
      <p className="font-semibold mb-1">Recovery complete</p>
      <p className="mb-2">
        Sign in with your new Secret Key and password, then set up two-factor
        authentication again.
      </p>
      <a
        href={SIGN_IN_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 text-action hover:underline"
      >
        Open 1Password
        <ExternalLink size={12} aria-hidden="true" />
      </a>
    </InfoAlert>
  );
}

function isRecentlyDone(me: OnePasswordMe): boolean {
  const req = me.lastRequest;
  if (req?.status !== "Completed" || !req.completedAt) return false;
  return Date.now() - new Date(req.completedAt).getTime() < DONE_FOR_MS;
}

/** The cards for an account in the caller's current state. */
function Recovery({ me }: { me: OnePasswordMe }) {
  const state = me.account?.state;
  const portalStarted = me.lastRequest?.status === "Started";

  if (state === "RECOVERY_STARTED") {
    if (!me.tracksCurrentRecovery) return <OutsideRecoveryAlert me={me} />;
    return (
      <>
        <InboxCard me={me} />
        <DegradedNote me={me} />
      </>
    );
  }

  if (state === "RECOVERY_ACCEPTED") {
    if (!me._links.completeRecovery) return <OutsideRecoveryAlert me={me} />;
    return (
      <>
        <FinishingCard me={me} />
        <DegradedNote me={me} />
      </>
    );
  }

  if (state === "ACTIVE" && portalStarted) return <PendingCard />;

  switch (me.eligibility.reason) {
    case "not-found":
      return (
        <InfoAlert variant="info">
          <p className="font-semibold mb-1">No 1Password account found</p>
          <p>
            No 1Password account uses the DFDS email address you signed in with.{" "}
            Ask in <SupportLink /> for help.
          </p>
        </InfoAlert>
      );
    case "unavailable":
      return (
        <InfoAlert variant="warning">
          The 1Password service did not answer. This page tries again by itself.
        </InfoAlert>
      );
    case "protected":
      return (
        <InfoAlert variant="info">
          <p className="font-semibold mb-1">Not available for this account</p>
          <p>
            Accounts with administrator rights in 1Password can't be recovered
            from the portal. Cloud Engineering can recover it for you. Ask in{" "}
            <SupportLink /> for help.
          </p>
        </InfoAlert>
      );
    case "state":
      return (
        <InfoAlert variant="info">
          <p className="font-semibold mb-1">Not available for this account</p>
          <p>
            Only active 1Password members can be recovered from the portal. Ask
            in <SupportLink /> for help.
          </p>
        </InfoAlert>
      );
    case "cap":
      return (
        <InfoAlert variant="warning">
          Too many recoveries have started recently. Try again later.
        </InfoAlert>
      );
  }

  if (!me._links.beginRecovery) return null;
  // No start button right after a completion, so a second recovery isn't one click away.
  if (isRecentlyDone(me)) return <DoneAlert />;
  return (
    <>
      <LastRequestNote me={me} />
      <DegradedNote me={me} />
      <StartCard me={me} />
    </>
  );
}

export default function OnePasswordPage() {
  const link = useOnePasswordLink();
  const {
    data: me,
    isFetched,
    isError,
    isFetching,
    refetch,
  } = useMyOnePasswordAccount(link.href);

  let main: React.ReactNode;
  if (link.meFailed) {
    main = (
      <InfoAlert variant="error">
        <p className="mb-2">
          Could not load your profile, so the page can't tell whether recovery
          is available to you.
        </p>
        <Button variant="outline" size="sm" onClick={() => link.refetchMe()}>
          Try again
        </Button>
      </InfoAlert>
    );
  } else if (!isFetched && !me) {
    main = (
      <>
        <Skeleton className="h-[118px] w-full" />
        <Skeleton className="h-[140px] w-full" />
      </>
    );
  } else if (isError) {
    main = (
      <InfoAlert variant="error">
        <p className="mb-2">Could not load your 1Password account.</p>
        <Button
          variant="outline"
          size="sm"
          disabled={isFetching}
          onClick={() => refetch()}
        >
          Try again
        </Button>
      </InfoAlert>
    );
  } else if (me) {
    main = (
      <>
        <AccountCard account={me.account} />
        <Recovery me={me} />
      </>
    );
  }

  return (
    <div className="px-5 md:px-8 py-6">
      <Header />
      <div className="flex flex-col gap-4">{main}</div>
    </div>
  );
}
