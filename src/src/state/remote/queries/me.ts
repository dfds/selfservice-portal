import { useContext } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import PreAppContext from "@/preAppContext";
import { ssuRequest } from "../query";
import { normalizeCapabilityFavourite } from "./capabilities";
import { createSsuQuery, createSsuMutation } from "../queryFactory";

export const useMe = createSsuQuery({
  queryKey: ["me"],
  urlSegments: ["me"],
  select: (data: any) => ({
    ...data,
    capabilities: Array.isArray(data?.capabilities)
      ? data.capabilities.map(normalizeCapabilityFavourite)
      : data?.capabilities,
  }),
  staleTime: 30000,
});

export const useUpdateMyPersonalInformation = createSsuMutation<{
  profileDefinition: any;
  user: { name: string; email: string };
}>({
  method: "PUT",
  urlSegments: (data) => [
    data.profileDefinition?._links?.personalInformation.href,
  ],
  payload: (data) => ({
    name: data.user.name,
    email: data.user.email,
  }),
});

export interface UserSettings {
  signedUpForEvents: boolean;
  showOnlyMyCapabilities: boolean;
  showDeletedCapabilities: boolean;
  seenWhatsNewIds: string[];
  dismissedWhatsNewIds: string[];
  completedWhatsNewIds: string[];
  seenReleaseNoteIds: string[];
}

export const useMyUserSettings = createSsuQuery<UserSettings>({
  queryKey: ["me", "settings"],
  urlSegments: ["me", "settings"],
});

export function useUpdateUserSettingsInformation() {
  const { isCloudEngineerEnabled } = useContext(PreAppContext);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: UserSettings) =>
      ssuRequest({
        method: "POST",
        urlSegments: ["me", "settings"],
        payload: settings,
        isCloudEngineerEnabled,
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me"] }),
        queryClient.invalidateQueries({ queryKey: ["eventsignups"] }),
      ]),
  });
}

export const useRegisterMyVisit = createSsuMutation<{
  profileDefinition: any;
}>({
  method: "POST",
  urlSegments: (data) => [data.profileDefinition?._links?.portalVisits.href],
  payload: () => null,
});
