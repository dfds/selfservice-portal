import React, { useState, useContext, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useEvents } from "@/state/remote/queries/events";
import AppContext from "@/AppContext";
import { allowsContentAction } from "@/state/remote/queries/contentModel";
import EventRecord from "./eventRecord";
import { useNavigate } from "react-router-dom";

export default function RecordingsSection() {
  const navigate = useNavigate();
  const { removeEvent } = useContext(AppContext);
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const { isFetched: isFetchedEvents, data: eventsData } = useEvents();

  useEffect(() => {
    if (eventsData) {
      const sorted = eventsData.items
        .filter(
          (event) =>
            event.status === "Published" ||
            allowsContentAction(event, "PATCH") ||
            allowsContentAction(event, "DELETE"),
        )
        .sort((a, b) => new Date(b.eventDate) - new Date(a.eventDate));
      setEvents(sorted);
    }
  }, [isFetchedEvents, eventsData]);

  return (
    <>
      {showDeleteModal && (
        <Dialog
          open={showDeleteModal}
          onOpenChange={(o) => !o && setShowDeleteModal(false)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Deletion</DialogTitle>
            </DialogHeader>
            <p className="text-[0.8125rem] text-secondary leading-relaxed">
              Are you sure you want to delete this event?
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setShowDeleteModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={async () => {
                  removeEvent(selectedEventId);
                  setSelectedEventId(null);
                  setShowDeleteModal(false);
                }}
              >
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {isFetchedEvents && events.length === 0 ? (
        <div className="bg-surface border border-card rounded-[8px] px-5 py-12 text-center">
          <p className="text-[0.875rem] text-muted font-mono">
            There are currently no events. Please check back later.
          </p>
        </div>
      ) : (
        <div className="bg-surface border border-card rounded-[8px] overflow-hidden">
          {events.map((event) => (
            <EventRecord
              key={event.id}
              event={event}
              onDeleteClick={() => {
                setSelectedEventId(event.id);
                setShowDeleteModal(true);
              }}
              onEditClick={() => {
                navigate(`/events/edit/${event.id}`);
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
