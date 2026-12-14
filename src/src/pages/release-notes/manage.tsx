import React from "react";
import { Navigate } from "react-router-dom";

// Keep existing bookmarks working; management is now part of the main list.
export default function ReleaseNotesManage() {
  return <Navigate to="/release-notes" replace />;
}
