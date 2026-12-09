import { contentText } from "@/components/ContentEditor/content";
import LinkifiedText from "@/components/Text/LinkifiedText";
import React from "react";
import { useNavigate } from "react-router-dom";
import { intlFormatDistance } from "date-fns";
import Page from "@/components/Page";
import ContentPublicationButton from "@/components/ContentEditor/ContentPublicationButton";
import { Badge } from "@/components/ui/badge";
import { InfoAlert } from "@/components/ui/InfoAlert";
import { allowsContentAction } from "@/state/remote/queries/contentModel";
import {
  useNews,
  useDeleteNews,
  useHighlightNews,
} from "@/state/remote/queries/news";
import { useMutationToast } from "@/hooks/useMutationToast";
import { Trash2, Plus, Newspaper, Star, Pencil } from "lucide-react";
import { useTopBarActions } from "@/components/TopBar/TopBarActionsContext";
import { TrackedButton } from "@/components/Tracking";
import { useRybbit } from "@/RybbitContext";

// ── News item row ─────────────────────────────────────────────────────────────

function NewsRow({ item, onDeleted, onEdit }) {
  const deleteNews = useDeleteNews();
  const { trackEvent } = useRybbit();
  const remove = useMutationToast(deleteNews, {
    invalidateKeys: [["news", "list"]],
    successMessage: "News item deleted",
    errorMessage: "Failed to delete news item",
    onSuccess: () => {
      trackEvent("news:deleted", { news_id: item.id });
      onDeleted();
    },
  });

  const highlightNews = useHighlightNews();
  const toggleHighlight = useMutationToast(highlightNews, {
    invalidateKeys: [["news", "list"]],
    successMessage: item.isHighlighted
      ? "Highlight removed"
      : "News item highlighted",
    errorMessage: "Failed to update highlight",
    onSuccess: () => {
      trackEvent("news:highlighted", {
        news_id: item.id,
        on: !item.isHighlighted,
      });
    },
  });

  const navigate = useNavigate();
  const timeAgo = intlFormatDistance(new Date(item.createdAt), new Date());
  const handleRowClick = (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    if (event.target.closest("a, button, [role='button']")) return;
    trackEvent("news:detail:opened", { news_id: item.id });
    navigate(`/news/v/${item.id}`);
  };

  return (
    <div
      onClick={handleRowClick}
      className="flex items-start gap-4 px-5 py-4 border-b border-divider last:border-0 group hover:bg-surface-muted transition-colors cursor-pointer"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <a
            href={`/news/v/${item.id}`}
            onClick={(event) => {
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey
              ) {
                return;
              }
              event.preventDefault();
              trackEvent("news:detail:opened", { news_id: item.id });
              navigate(`/news/v/${item.id}`);
            }}
            className="no-underline text-[0.875rem] font-semibold text-primary leading-snug group-hover:text-action transition-colors"
          >
            {item.title}
          </a>
          <Badge
            variant={item.status === "Published" ? "soft-success" : "outline"}
          >
            {item.status}
          </Badge>
          {item.isHighlighted && (
            <span className="inline-flex items-center h-[18px] px-1.5 rounded-[4px] bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-mono text-[0.625rem] tracking-[0.04em]">
              highlighted
            </span>
          )}
        </div>
        <div className="text-[0.8125rem] text-secondary leading-relaxed line-clamp-2">
          <LinkifiedText
            text={contentText(item.body || "")}
            linkClassName="text-action underline"
            onLinkClick={(e) => e.stopPropagation()}
          />
        </div>
        <div className="mt-1.5 font-mono text-[0.6875rem] text-muted">
          {timeAgo}
          {item.createdBy && (
            <span className="ml-2 text-muted opacity-70">
              by {item.createdBy}
            </span>
          )}
        </div>
      </div>

      <ContentPublicationButton item={item} />
      {(allowsContentAction(item, "PATCH") ||
        allowsContentAction(item, "DELETE")) && (
        <div className="flex-shrink-0 flex items-center gap-1">
          {allowsContentAction(item, "PATCH") && (
            <button
              aria-label={
                item.isHighlighted
                  ? `Remove highlight from "${item.title}"`
                  : `Highlight "${item.title}"`
              }
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleHighlight({
                  id: item.id,
                  isHighlighted: !item.isHighlighted,
                });
              }}
              disabled={highlightNews.isPending}
              className={`p-1.5 rounded-[5px] transition-colors disabled:opacity-40 ${
                item.isHighlighted
                  ? "text-amber-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20"
                  : "text-muted hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/20"
              }`}
            >
              <Star
                size={14}
                fill={item.isHighlighted ? "currentColor" : "none"}
              />
            </button>
          )}
          {allowsContentAction(item, "PATCH") && (
            <button
              aria-label={`Edit "${item.title}"`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onEdit(item);
              }}
              className="p-1.5 rounded-[5px] text-muted hover:text-action hover:bg-blue-50 dark:hover:bg-blue-950/20 transition-colors"
            >
              <Pencil size={14} />
            </button>
          )}
          {allowsContentAction(item, "DELETE") && (
            <button
              aria-label={`Delete "${item.title}"`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                remove({ id: item.id });
              }}
              disabled={deleteNews.isPending}
              className="p-1.5 rounded-[5px] text-muted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Page skeleton ─────────────────────────────────────────────────────────────

function NewsListSkeleton() {
  return (
    <div className="bg-surface border border-card rounded-[8px] overflow-hidden animate-pulse">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="px-5 py-4 border-b border-divider last:border-0"
        >
          <div className="h-[14px] w-2/3 rounded bg-surface-muted mb-2" />
          <div className="h-[12px] w-full rounded bg-surface-muted mb-1" />
          <div className="h-[12px] w-4/5 rounded bg-surface-muted" />
        </div>
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function NewsPage() {
  const { setActions } = useTopBarActions();
  const navigate = useNavigate();

  const { data, isFetched } = useNews();
  const canCreate = allowsContentAction(data, "POST");

  React.useEffect(() => {
    if (!canCreate) {
      setActions(null);
      return;
    }
    setActions(
      <TrackedButton
        trackName="News-CreateClicked"
        rybbitEvent={{ name: "news:create:opened" }}
        size="sm"
        onClick={() => navigate("/news/create")}
      >
        <Plus size={14} className="mr-1" />
        New item
      </TrackedButton>,
    );
    return () => setActions(null);
  }, [canCreate]);

  const items = data?.items ?? [];
  const visibleItems = items.filter(
    (item) =>
      item.isRelevant ||
      allowsContentAction(item, "PATCH") ||
      allowsContentAction(item, "DELETE"),
  );

  return (
    <Page title="News">
      <InfoAlert className="mb-4 animate-fade-up animate-stagger-1">
        <p className="font-semibold mb-1">Platform news</p>
        <p>
          Updates, announcements and other news from the Cloud Engineering
          platform team.
        </p>
      </InfoAlert>

      {!isFetched ? (
        <NewsListSkeleton />
      ) : visibleItems.length === 0 ? (
        <div className="bg-surface border border-card rounded-[8px] px-5 py-12 text-center animate-fade-up">
          <Newspaper size={32} className="text-muted mx-auto mb-3" />
          <p className="text-[0.875rem] text-muted font-mono">
            No news items yet
          </p>
        </div>
      ) : (
        <div className="bg-surface border border-card rounded-[8px] overflow-hidden animate-fade-up">
          {visibleItems.map((item) => (
            <NewsRow
              key={item.id}
              item={item}
              onDeleted={() => {}}
              onEdit={(item) => navigate(`/news/edit/${item.id}`)}
            />
          ))}
        </div>
      )}
    </Page>
  );
}
