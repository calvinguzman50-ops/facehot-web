// Archivo: client/src/pages/Home.tsx
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { COOKIE_NAME, startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { inferMimeType, mediaTypeForFile, timeAgo } from "@/lib/facehot-utils";
import { ArrowLeft, ArrowUp, Camera, Home as HomeIcon, Pencil, RefreshCw, Send, X } from "lucide-react";

type MediaType = "image" | "video";
type Comment = { id: string; authorKey: string; author: string; text: string; createdAt: Date | number };
type Viewer = {
  viewerKey: string;
  viewerOpenId?: string | null;
  viewerName?: string | null;
  viewerAvatarUrl?: string | null;
  viewerLocation?: string | null;
  createdAt: Date | number;
};
type Post = {
  id: string;
  authorKey: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  text: string;
  createdAt: Date | number;
  mediaType?: MediaType | null;
  mediaUrl?: string | null;
  authorLocation?: string | null;
  likes: string[];
  comments: Comment[];
  viewCount?: number;
  playCount?: number;
};
type Section = "feed" | "profile" | "photos" | "videos" | "users" | "chat" | "search";
type HistoryEntry = { section: Section; profileId?: string | null };

const USER_KEY = "facehot-web-user-v1";
const AUTHOR_KEY = "facehot-web-author-key-v1";
const GUEST_TOKEN_KEY = "facehot-web-guest-token-v1";
const RECOVERY_CODE_KEY = "facehot-web-recovery-code-v1";
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_INLINE_FALLBACK_BYTES = 8 * 1024 * 1024;
const MAX_AVATAR_BYTES = 3.5 * 1024 * 1024;
const defaultUser = { name: "Usuario local", avatar: "", location: "" };

class UploadError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function readUser() {
  try {
    const saved = localStorage.getItem(USER_KEY);
    return saved ? { ...defaultUser, ...JSON.parse(saved) } : defaultUser;
  } catch {
    return defaultUser;
  }
}

function readAuthorKey() {
  try {
    const saved = localStorage.getItem(AUTHOR_KEY);
    if (saved) return saved;
    const key =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(AUTHOR_KEY, key);
    return key;
  } catch {
    return `guest-${Date.now()}`;
  }
}

function readGuestToken() {
  try {
    return localStorage.getItem(GUEST_TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function readRecoveryCode() {
  try {
    return localStorage.getItem(RECOVERY_CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

function readSessionBearerToken() {
  try {
    const raw = sessionStorage.getItem("manus-cookie");
    if (!raw) return "";
    const prefix = `${COOKIE_NAME}=`;
    const pair = raw.split(";").find(item => item.trim().startsWith(prefix));
    return pair?.trim().slice(prefix.length) ?? "";
  } catch {
    return "";
  }
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function uploadMediaFile(
  file: File,
  authHeaders: Record<string, string>,
  onProgress: (percent: number) => void
): Promise<{ url: string; mediaType: MediaType }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", inferMimeType(file.type, file.name));
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));

    const bearer = readSessionBearerToken();
    if (bearer) xhr.setRequestHeader("Authorization", `Bearer ${bearer}`);
    Object.entries(authHeaders).forEach(([key, value]) => {
      if (value) xhr.setRequestHeader(key, value);
    });

    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && parsed.url) {
          onProgress(100);
          resolve({ url: String(parsed.url), mediaType: parsed.mediaType === "video" ? "video" : "image" });
          return;
        }
        reject(new UploadError(parsed.error || `Error al subir archivo (${xhr.status})`, xhr.status));
      } catch {
        reject(new UploadError(`Error al subir archivo (${xhr.status})`, xhr.status));
      }
    };

    xhr.onerror = () => reject(new UploadError("Error de red al subir el archivo.", 0));
    xhr.send(file);
  });
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function timestamp(value: Date | number) {
  return value instanceof Date ? value.getTime() : value;
}

function displayPlace(value?: string | null) {
  if (!value) return "";
  const parts = value.split(",").map(part => part.trim()).filter(Boolean);
  const countryCode = parts.at(-1);
  if (!countryCode || !/^[A-Z]{2}$/.test(countryCode)) return value;
  try {
    const country = new Intl.DisplayNames(["es"], { type: "region" }).of(countryCode) ?? countryCode;
    return [...parts.slice(0, -1), country].join(", ");
  } catch {
    return value;
  }
}

export default function Home() {
  const auth = useAuth();
  const initialUser = useMemo(readUser, []);
  const [localAuthorKey, setLocalAuthorKey] = useState(readAuthorKey);
  const authorKey = auth.user?.openId ?? localAuthorKey;
  const [guestToken, setGuestToken] = useState(readGuestToken);
  const [guestRecoveryCode, setGuestRecoveryCode] = useState(() => readRecoveryCode() || readGuestToken());
  const [guestName, setGuestName] = useState(initialUser.name === "Usuario local" ? "" : initialUser.name);
  const [guestAvatar, setGuestAvatar] = useState(initialUser.avatar || "");
  const [guestLocation, setGuestLocation] = useState(initialUser.location || "");
  const [guestProfileDirty, setGuestProfileDirty] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const displayName = auth.user?.name ?? (guestName.trim() || "Visitante");
  const commentAuthorName =
    auth.user?.name?.trim() ||
    guestName.trim() ||
    (guestLocation.trim() ? `Visitante de ${guestLocation.trim()}` : "Visitante");

  const utils = trpc.useUtils();
  const postsQuery = trpc.facehot.list.useQuery();
  const createPostMutation = trpc.facehot.createPost.useMutation();
  const updatePostMutation = trpc.facehot.updatePost.useMutation();
  const deletePostMutation = trpc.facehot.deletePost.useMutation();
  const commentMutation = trpc.facehot.addComment.useMutation();
  const likeMutation = trpc.facehot.toggleLike.useMutation();
  const recordViewMutation = trpc.facehot.recordView.useMutation();
  const recordVideoPlayMutation = trpc.facehot.recordVideoPlay.useMutation();
  const updateProfileMutation = trpc.facehot.updateProfile.useMutation();
  const createGuestProfileMutation = trpc.facehot.createGuestProfile.useMutation();
  const updateGuestProfileMutation = trpc.facehot.updateGuestProfile.useMutation();

  const [userSearch, setUserSearch] = useState("");
  const [postSearch, setPostSearch] = useState("");
  const [selectedProfileOpenId, setSelectedProfileOpenId] = useState<string | null>(null);
  const [selectedViewPostId, setSelectedViewPostId] = useState<string | null>(null);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileAvatarDraft, setProfileAvatarDraft] = useState<string | undefined>();
  const [selectedUser, setSelectedUser] = useState<{
    openId: string;
    name: string | null;
    profileName?: string | null;
    avatarUrl?: string | null;
    email: string | null;
  } | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const [section, setSection] = useState<Section>("feed");

  const usersQuery = trpc.facehot.searchUsers.useQuery(
    { query: userSearch },
    { enabled: auth.isAuthenticated && userSearch.trim().length > 1 }
  );
  const allUsersQuery = trpc.facehot.listUsers.useQuery(undefined, { enabled: auth.isAuthenticated });
  const conversationsQuery = trpc.facehot.conversations.useQuery(undefined, {
    enabled: auth.isAuthenticated,
    refetchInterval: 8000,
  });
  const messagesQuery = trpc.facehot.messages.useQuery(
    { otherOpenId: selectedUser?.openId ?? "" },
    { enabled: auth.isAuthenticated && Boolean(selectedUser), refetchInterval: 5000 }
  );
  const sendMessageMutation = trpc.facehot.sendMessage.useMutation();
  const postSearchQuery = trpc.facehot.searchPosts.useQuery(
    { query: postSearch },
    { enabled: postSearch.trim().length > 1 }
  );
  const activeProfileId = selectedProfileOpenId ?? auth.user?.openId ?? authorKey;
  const profileQuery = trpc.facehot.profile.useQuery(
    { openId: activeProfileId },
    { enabled: Boolean(activeProfileId) && section === "profile" }
  );
  const viewersQuery = trpc.facehot.viewers.useQuery(
    {
      postId: selectedViewPostId ?? "",
      authorKey: postsQuery.data?.find(post => post.id === selectedViewPostId)?.authorKey ?? "",
      recoveryCode: auth.isAuthenticated ? undefined : guestRecoveryCode || readRecoveryCode() || guestToken,
    },
    {
      enabled: Boolean(
        selectedViewPostId &&
          postsQuery.data?.some(post => post.id === selectedViewPostId && post.authorKey === authorKey)
      ),
    }
  );
  const guestProfileQuery = trpc.facehot.guestProfile.useQuery(
    { recoveryCode: recoveryCode.trim() },
    { enabled: recoveryCode.trim().length > 20 }
  );

  const [sectionHistory, setSectionHistory] = useState<HistoryEntry[]>([]);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [topPanelOpen, setTopPanelOpen] = useState(false);
  const [createPanelOpen, setCreatePanelOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [toast, setToast] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const touchStartY = useRef<number | null>(null);
  const recordedViewsRef = useRef<Set<string>>(new Set());
  const playedVideosRef = useRef<Set<string>>(new Set());

  const posts = (postsQuery.data ?? []) as Post[];
  const searchedPosts = (postSearchQuery.data ?? []) as Post[];
  const viewers = (viewersQuery.data ?? []) as Viewer[];

  const showToast = (message: string) => setToast(message);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!posts.length || !authorKey) return;
    const unseen = posts.filter(post => !recordedViewsRef.current.has(`${authorKey}:${post.id}`));
    if (!unseen.length) return;
    unseen.forEach(post => recordedViewsRef.current.add(`${authorKey}:${post.id}`));
    void Promise.allSettled(
      unseen.map(post => recordViewMutation.mutateAsync({ postId: post.id, viewerKey: authorKey }))
    );
  }, [posts, authorKey]);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 360);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const profile = profileQuery.data?.user;
    if (!profile) return;
    setProfileNameDraft(profile.profileName ?? profile.name ?? "Usuario FaceHot");
    setProfileAvatarDraft(undefined);
  }, [profileQuery.data?.user]);

  useEffect(() => {
    const profile = guestProfileQuery.data;
    if (!profile) return;
    const recoveredCode = ("recoveryCode" in profile ? profile.recoveryCode : undefined) ?? recoveryCode.trim();
    localStorage.setItem(GUEST_TOKEN_KEY, profile.accessToken);
    localStorage.setItem(AUTHOR_KEY, profile.accessToken);
    localStorage.setItem(RECOVERY_CODE_KEY, recoveredCode);
    localStorage.setItem(
      USER_KEY,
      JSON.stringify({
        name: profile.profileName,
        avatar: profile.avatarUrl ?? "",
        location: profile.location ?? "",
      })
    );
    setGuestToken(profile.accessToken);
    setGuestRecoveryCode(recoveredCode);
    setLocalAuthorKey(profile.accessToken);
    setGuestName(profile.profileName);
    setGuestAvatar(profile.avatarUrl ?? "");
    setGuestLocation(profile.location ?? "");
    setGuestProfileDirty(false);
    setRecoveryCode("");
    showToast("Perfil visitante recuperado");
  }, [guestProfileQuery.data]);

  const photos = useMemo(() => posts.filter(post => post.mediaType === "image"), [posts]);
  const videos = useMemo(() => posts.filter(post => post.mediaType === "video"), [posts]);
  const conversationIds = useMemo(
    () => new Set((conversationsQuery.data ?? []).map(item => item.user.openId)),
    [conversationsQuery.data]
  );
  const availableUsers = useMemo(
    () => (allUsersQuery.data ?? []).filter(person => !conversationIds.has(person.openId)),
    [allUsersQuery.data, conversationIds]
  );

  const selectSection = (next: Section, profileId?: string) => {
    const nextProfileId = next === "profile" ? profileId ?? auth.user?.openId ?? authorKey : null;
    const isSameView = next === section && (next !== "profile" || nextProfileId === selectedProfileOpenId);
    if (!isSameView) {
      setSectionHistory(current => [...current, { section, profileId: selectedProfileOpenId }]);
    }
    if (next === "profile") {
      setSelectedProfileOpenId(nextProfileId);
      setIsEditingProfile(false);
    }
    setSelectedViewPostId(null);
    setSection(next);
    setTopPanelOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goBack = () => {
    const previous = sectionHistory.at(-1);
    if (!previous) return;
    setSectionHistory(current => current.slice(0, -1));
    setSection(previous.section);
    setSelectedProfileOpenId(previous.profileId ?? null);
    setSelectedViewPostId(null);
    setIsEditingProfile(false);
    setTopPanelOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goHome = () => {
    if (section !== "feed") {
      setSectionHistory(current => [...current, { section, profileId: selectedProfileOpenId }]);
    }
    setSection("feed");
    setSelectedProfileOpenId(null);
    setSelectedViewPostId(null);
    setIsEditingProfile(false);
    setTopPanelOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const copyRecoveryCode = async () => {
    try {
      await navigator.clipboard.writeText(guestRecoveryCode);
      showToast("Código de recuperación copiado");
    } catch (error) {
      console.error(error);
      showToast("No se pudo copiar; anótalo manualmente");
    }
  };

  const createGuestIdentity = async () => {
    if (!guestName.trim()) {
      showToast("Escribe el nombre o apodo para crear tu perfil");
      return;
    }
    try {
      const profile = await createGuestProfileMutation.mutateAsync({
        profileName: guestName.trim(),
        avatarUrl: guestAvatar || undefined,
        location: guestLocation.trim() || undefined,
      });
      localStorage.setItem(GUEST_TOKEN_KEY, profile.accessToken);
      localStorage.setItem(AUTHOR_KEY, profile.accessToken);
      localStorage.setItem(RECOVERY_CODE_KEY, profile.recoveryCode);
      localStorage.setItem(
        USER_KEY,
        JSON.stringify({
          name: profile.profileName,
          avatar: profile.avatarUrl ?? "",
          location: profile.location ?? "",
        })
      );
      setGuestToken(profile.accessToken);
      setGuestRecoveryCode(profile.recoveryCode);
      setLocalAuthorKey(profile.accessToken);
      setGuestName(profile.profileName);
      setGuestProfileDirty(false);
      setRecoveryConfirmed(false);
      showToast("Perfil creado. Guarda el código antes de publicar.");
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo crear el perfil visitante"));
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) {
      setFile(null);
      return;
    }
    const detectedType = mediaTypeForFile(selected.type, selected.name);
    if (!detectedType) {
      showToast("Formato no soportado. Elige una imagen o un video.");
      event.target.value = "";
      setFile(null);
      return;
    }
    if (selected.size > MAX_UPLOAD_BYTES) {
      showToast("El archivo supera el máximo permitido (50 MB).");
      event.target.value = "";
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const readAvatarFile = async (selected: File): Promise<string | null> => {
    if (mediaTypeForFile(selected.type, selected.name) !== "image") {
      showToast("La foto de perfil debe ser una imagen.");
      return null;
    }
    if (selected.size > MAX_AVATAR_BYTES) {
      showToast("La foto de perfil no debe superar 3.5 MB.");
      return null;
    }
    return readFile(selected);
  };

  const handleProfileAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    const dataUrl = await readAvatarFile(selected);
    if (dataUrl) setProfileAvatarDraft(dataUrl);
  };

  const handleGuestAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    const dataUrl = await readAvatarFile(selected);
    if (dataUrl) {
      setGuestAvatar(dataUrl);
      setGuestProfileDirty(true);
    }
  };

  const saveGuestIdentity = async () => {
    const accessToken = guestToken || readGuestToken();
    const activeRecoveryCode = guestRecoveryCode || readRecoveryCode() || accessToken;
    if (!accessToken || !activeRecoveryCode || !guestName.trim()) {
      showToast("Escribe un nombre y recupera tu perfil primero");
      return;
    }
    try {
      const updated = await updateGuestProfileMutation.mutateAsync({
        accessToken,
        recoveryCode: activeRecoveryCode,
        profileName: guestName.trim(),
        avatarUrl: guestAvatar || undefined,
        location: guestLocation.trim(),
      });
      localStorage.setItem(
        USER_KEY,
        JSON.stringify({
          name: updated.profileName,
          avatar: updated.avatarUrl ?? "",
          location: updated.location ?? "",
        })
      );
      setGuestAvatar(updated.avatarUrl ?? "");
      setGuestLocation(updated.location ?? "");
      setGuestProfileDirty(false);
      await Promise.all([
        utils.facehot.list.invalidate(),
        section === "profile" ? profileQuery.refetch() : Promise.resolve(),
      ]);
      setIsEditingProfile(false);
      showToast("Perfil visitante actualizado");
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo actualizar el perfil visitante"));
    }
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!auth.isAuthenticated || !profileNameDraft.trim()) return;
    try {
      await updateProfileMutation.mutateAsync({
        profileName: profileNameDraft.trim(),
        avatarUrl: profileAvatarDraft,
      });
      await Promise.all([utils.facehot.list.invalidate(), profileQuery.refetch()]);
      setIsEditingProfile(false);
      showToast("Perfil actualizado");
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo actualizar el perfil"));
    }
  };

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() && !file) {
      showToast("Escribe algo o selecciona un archivo");
      return;
    }
    if (!auth.isAuthenticated && !guestName.trim()) {
      showToast("Escribe el nombre con el que aparecerás en FaceHot");
      return;
    }
    const activeGuestToken = guestToken || readGuestToken();
    const activeRecoveryCode = guestRecoveryCode || readRecoveryCode() || activeGuestToken;
    if (!auth.isAuthenticated && (!activeGuestToken || !activeRecoveryCode)) {
      showToast("Crea un perfil o recupera el existente antes de publicar");
      return;
    }
    if (!auth.isAuthenticated && !recoveryConfirmed) {
      showToast("Confirma que guardaste el código de recuperación");
      return;
    }

    setIsUploading(true);
    setProgress(0);
    const selectedFile = file;
    let mediaUrl: string | undefined;
    let mediaType: MediaType | undefined;

    try {
      if (!auth.isAuthenticated && guestProfileDirty) {
        await updateGuestProfileMutation.mutateAsync({
          accessToken: activeGuestToken,
          recoveryCode: activeRecoveryCode,
          profileName: guestName.trim(),
          avatarUrl: guestAvatar || undefined,
          location: guestLocation.trim(),
        });
        setGuestProfileDirty(false);
      }

      if (selectedFile) {
        mediaType = mediaTypeForFile(selectedFile.type, selectedFile.name);
        if (!mediaType) {
          throw new Error("Formato de archivo no soportado.");
        }

        const uploadHeaders: Record<string, string> = auth.isAuthenticated
          ? {}
          : {
              "x-facehot-author-key": activeGuestToken,
              "x-facehot-recovery-code": activeRecoveryCode,
            };

        try {
          const uploaded = await uploadMediaFile(selectedFile, uploadHeaders, setProgress);
          mediaUrl = uploaded.url;
          mediaType = uploaded.mediaType;
        } catch (uploadError) {
          if (
            uploadError instanceof UploadError &&
            uploadError.status === 503 &&
            selectedFile.size <= MAX_INLINE_FALLBACK_BYTES
          ) {
            mediaUrl = await readFile(selectedFile);
            setProgress(100);
          } else if (uploadError instanceof UploadError && uploadError.status === 503) {
            throw new Error(
              "Para subir videos mayores a 8 MB se requiere configurar el almacenamiento en la nube."
            );
          } else {
            throw uploadError;
          }
        }
      } else {
        setProgress(100);
      }

      await createPostMutation.mutateAsync({
        id: `post-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        authorKey: auth.isAuthenticated ? authorKey : activeGuestToken,
        authorName: displayName,
        recoveryCode: auth.isAuthenticated ? undefined : activeRecoveryCode,
        text: draft.trim(),
        mediaType,
        mediaUrl,
      });

      await utils.facehot.list.invalidate();
      setDraft("");
      setFile(null);
      setProgress(null);
      setIsUploading(false);
      setRecoveryConfirmed(false);
      setCreatePanelOpen(false);
      showToast("Se publicó correctamente en la nube");
    } catch (error) {
      console.error(error);
      setProgress(null);
      setIsUploading(false);
      showToast(getErrorMessage(error, "No se pudo guardar la publicación"));
    }
  };

  const toggleLike = async (postId: string) => {
    try {
      await likeMutation.mutateAsync({ postId, authorKey });
      await utils.facehot.list.invalidate();
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo actualizar el like"));
    }
  };

  const recordVideoPlay = async (postId: string) => {
    if (playedVideosRef.current.has(postId)) return;
    playedVideosRef.current.add(postId);
    try {
      await recordVideoPlayMutation.mutateAsync({ postId });
      await utils.facehot.list.invalidate();
    } catch (error) {
      playedVideosRef.current.delete(postId);
      console.error(error);
    }
  };

  const addComment = async (postId: string) => {
    const text = (commentDrafts[postId] ?? "").trim();
    if (!text) return;
    try {
      await commentMutation.mutateAsync({
        id: `comment-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        postId,
        authorKey,
        authorName: commentAuthorName,
        text,
      });
      setCommentDrafts(current => ({ ...current, [postId]: "" }));
      await utils.facehot.list.invalidate();
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo guardar el comentario"));
    }
  };

  const deletePost = async (postId: string) => {
    if (!window.confirm("¿Eliminar esta publicación?")) return;
    try {
      await deletePostMutation.mutateAsync({
        postId,
        authorKey,
        recoveryCode: auth.isAuthenticated ? undefined : guestRecoveryCode || readRecoveryCode() || guestToken,
      });
      await Promise.all([
        utils.facehot.list.invalidate(),
        section === "profile" ? profileQuery.refetch() : Promise.resolve(),
      ]);
      if (selectedViewPostId === postId) setSelectedViewPostId(null);
      showToast("Publicación eliminada");
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo eliminar la publicación"));
    }
  };

  const saveEdit = async (postId: string) => {
    try {
      await updatePostMutation.mutateAsync({
        postId,
        authorKey,
        recoveryCode: auth.isAuthenticated ? undefined : guestRecoveryCode || readRecoveryCode() || guestToken,
        text: editingText.trim(),
      });
      await utils.facehot.list.invalidate();
      setEditingId(null);
      showToast("Publicación actualizada");
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo actualizar la publicación"));
    }
  };

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const text = messageDraft.trim();
    if (!selectedUser || !text) return;
    try {
      await sendMessageMutation.mutateAsync({
        id: `message-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        recipientOpenId: selectedUser.openId,
        text,
      });
      setMessageDraft("");
      await Promise.all([
        utils.facehot.messages.invalidate({ otherOpenId: selectedUser.openId }),
        utils.facehot.conversations.invalidate(),
      ]);
    } catch (error) {
      console.error(error);
      showToast(getErrorMessage(error, "No se pudo enviar el mensaje"));
    }
  };

  const renderPost = (post: Post) => {
    const liked = post.likes.includes(authorKey);
    const canEdit = post.authorKey === authorKey;
    return (
      <article className="post-card" key={post.id}>
        <button className="post-meta profile-link" onClick={() => selectSection("profile", post.authorKey)}>
          <div className="avatar">
            {post.authorAvatarUrl ? (
              <img src={post.authorAvatarUrl} alt="" />
            ) : (
              post.authorName.slice(0, 1).toUpperCase()
            )}
          </div>
          <div>
            <strong>{post.authorName}</strong>
            <span>{[timeAgo(timestamp(post.createdAt)), displayPlace(post.authorLocation)].filter(Boolean).join(" · ")}</span>
          </div>
        </button>
        {editingId === post.id ? (
          <div className="edit-area">
            <textarea value={editingText} onChange={event => setEditingText(event.target.value)} />
            <div className="inline-actions">
              <button className="primary" onClick={() => void saveEdit(post.id)}>
                Guardar
              </button>
              <button onClick={() => setEditingId(null)}>Cancelar</button>
            </div>
          </div>
        ) : post.text ? (
          <p className="post-text">{post.text}</p>
        ) : null}
        {post.mediaUrl && post.mediaType === "image" ? (
          <img className="post-media" src={post.mediaUrl} alt={`Imagen de ${post.authorName}`} />
        ) : null}
        {post.mediaUrl && post.mediaType === "video" ? (
          <video
            className="post-media"
            src={post.mediaUrl}
            controls
            playsInline
            preload="metadata"
            onPlay={() => void recordVideoPlay(post.id)}
          />
        ) : null}
        <div className="post-actions">
          <span>
            {post.likes.length} Me gusta · {post.comments.length} Comentarios ·{" "}
            {canEdit ? (
              <button
                className="views-link"
                onClick={() => setSelectedViewPostId(selectedViewPostId === post.id ? null : post.id)}
              >
                {post.viewCount ?? 0} vistas · quién la vio
              </button>
            ) : (
              <span>{post.viewCount ?? 0} vistas</span>
            )}
            {post.mediaType === "video" ? ` · ${post.playCount ?? 0} reproducciones` : null}
          </span>
          <div className="action-buttons">
            <button className={liked ? "liked" : ""} onClick={() => void toggleLike(post.id)}>
              {liked ? "Ya no me gusta" : "Me gusta"}
            </button>
            <button onClick={() => setOpenComments(current => ({ ...current, [post.id]: !current[post.id] }))}>
              Comentar
            </button>
            {canEdit ? (
              <>
                <button
                  onClick={() => {
                    setEditingId(post.id);
                    setEditingText(post.text);
                  }}
                >
                  Editar
                </button>
                <button className="danger" onClick={() => void deletePost(post.id)}>
                  Eliminar
                </button>
              </>
            ) : null}
          </div>
        </div>
        {openComments[post.id] ? (
          <div className="comments">
            {post.comments.map(comment => (
              <p key={comment.id}>
                <strong>{comment.author}</strong> {comment.text}
              </p>
            ))}
            <form
              onSubmit={event => {
                event.preventDefault();
                void addComment(post.id);
              }}
              className="comment-form"
            >
              <input
                value={commentDrafts[post.id] ?? ""}
                onChange={event => setCommentDrafts(current => ({ ...current, [post.id]: event.target.value }))}
                placeholder="Escribe un comentario..."
              />
              <button className="primary" type="submit">
                Enviar
              </button>
            </form>
          </div>
        ) : null}
      </article>
    );
  };

  const renderContent = () => {
    if (postsQuery.isLoading) return <div className="empty empty-card">Conectando con la nube...</div>;
    if (postsQuery.isError)
      return <div className="empty empty-card">No se pudo conectar con la base de datos. Intenta recargar.</div>;

    if (section === "profile") {
      const profile = profileQuery.data;
      const profileUser = profile?.user;
      const isGuestProfile = Boolean(profileUser && "isGuest" in profileUser && profileUser.isGuest);
      const profilePlace =
        profileUser && "isGuest" in profileUser
          ? displayPlace([profileUser.location, profileUser.countryCode].filter(Boolean).join(", "))
          : "";
      const profilePosts = (profile?.posts ?? []) as Post[];
      const isOwnProfile = auth.user?.openId
        ? auth.user.openId === activeProfileId
        : activeProfileId === authorKey;
      const canMessageProfile = Boolean(!isOwnProfile && profileUser && !isGuestProfile);

      return (
        <>
          <div className="profile-hero">
            <div className="profile-avatar">
              {profileUser?.avatarUrl ? (
                <img src={profileUser.avatarUrl} alt="Foto de perfil" />
              ) : (
                <span>{(profileUser?.profileName ?? profileUser?.name ?? displayName).slice(0, 1).toUpperCase()}</span>
              )}
            </div>
            <div className="profile-info">
              <p className="eyebrow">PERFIL FACEHOT</p>
              <div className="profile-title-row">
                <h2>{profileUser?.profileName ?? profileUser?.name ?? displayName}</h2>
                {isOwnProfile && (auth.isAuthenticated || Boolean(guestToken)) ? (
                  <button
                    className="icon-button profile-edit-toggle"
                    aria-label="Editar nombre y foto"
                    title="Editar nombre y foto"
                    onClick={() => setIsEditingProfile(current => !current)}
                  >
                    <Pencil size={15} />
                  </button>
                ) : null}
              </div>
              <p>
                {profileUser?.email ?? (profilePlace || "Perfil visitante")} · {profilePosts.length} publicaciones
              </p>
            </div>
            {canMessageProfile && profileUser ? (
              <button
                className="icon-button outline"
                aria-label="Enviar mensaje"
                title="Enviar mensaje"
                onClick={() => {
                  if (!auth.isAuthenticated) {
                    startLogin();
                    return;
                  }
                  setSelectedUser({
                    openId: profileUser.openId,
                    name: profileUser.profileName ?? profileUser.name,
                    email: profileUser.email,
                  });
                  selectSection("chat");
                }}
              >
                <Send size={17} />
              </button>
            ) : null}
          </div>

          {isOwnProfile && isEditingProfile && auth.isAuthenticated ? (
            <form className="profile-editor" onSubmit={saveProfile}>
              <input
                value={profileNameDraft}
                onChange={event => setProfileNameDraft(event.target.value)}
                placeholder="Tu nombre público"
              />
              <div className="inline-actions" style={{ justifyContent: "space-between" }}>
                <label className="icon-button outline avatar-picker" title="Cambiar foto de perfil">
                  <Camera size={16} />
                  <span>{profileAvatarDraft ? "Foto lista" : "Cambiar foto"}</span>
                  <input type="file" accept="image/*" onChange={handleProfileAvatar} />
                </label>
                <div className="inline-actions">
                  <button type="button" className="outline" onClick={() => setIsEditingProfile(false)}>
                    Cancelar
                  </button>
                  <button className="primary" disabled={updateProfileMutation.isPending}>
                    Guardar
                  </button>
                </div>
              </div>
            </form>
          ) : null}

          {isOwnProfile && isEditingProfile && !auth.isAuthenticated && guestToken ? (
            <div className="profile-editor">
              <input
                value={guestName}
                onChange={event => {
                  setGuestName(event.target.value);
                  setGuestProfileDirty(true);
                }}
                placeholder="Tu nombre o apodo"
              />
              <input
                value={guestLocation}
                onChange={event => {
                  setGuestLocation(event.target.value);
                  setGuestProfileDirty(true);
                }}
                placeholder="Localidad o departamento (opcional)"
                maxLength={120}
              />
              <div className="inline-actions" style={{ justifyContent: "space-between" }}>
                <label className="icon-button outline avatar-picker" title="Cambiar foto de perfil">
                  <Camera size={16} />
                  <span>{guestAvatar ? "Cambiar foto" : "Añadir foto"}</span>
                  <input type="file" accept="image/*" onChange={handleGuestAvatar} />
                </label>
                <div className="inline-actions">
                  <button type="button" className="outline" onClick={() => setIsEditingProfile(false)}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={updateGuestProfileMutation.isPending}
                    onClick={() => void saveGuestIdentity()}
                  >
                    Guardar
                  </button>
                </div>
              </div>
              {guestRecoveryCode ? (
                <div className="recovery-code">
                  <small>
                    Código de recuperación: <code>{guestRecoveryCode}</code>
                  </small>
                  <button type="button" className="outline" onClick={() => void copyRecoveryCode()}>
                    Copiar
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <h3 className="profile-posts-title">Publicaciones</h3>
          <div className="profile-collage">
            {profilePosts.length ? (
              profilePosts.map(post => (
                <article className="collage-tile" key={post.id}>
                  {post.mediaUrl && post.mediaType === "image" ? (
                    <img src={post.mediaUrl} alt="Publicación" />
                  ) : post.mediaUrl && post.mediaType === "video" ? (
                    <video
                      src={post.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      onPlay={() => void recordVideoPlay(post.id)}
                    />
                  ) : (
                    <div className="collage-text">{post.text || "Publicación multimedia"}</div>
                  )}
                  <div className="collage-actions">
                    <button onClick={() => void toggleLike(post.id)}>
                      {post.likes.includes(authorKey) ? "♥" : "♡"} {post.likes.length}
                    </button>
                    <span>
                      {post.viewCount ?? 0} vistas
                      {post.mediaType === "video" ? ` · ${post.playCount ?? 0} rep.` : ""}
                    </span>
                    {isOwnProfile ? (
                      <>
                        <button
                          onClick={() => setSelectedViewPostId(selectedViewPostId === post.id ? null : post.id)}
                          aria-label="Ver quién vio la publicación"
                        >
                          Quién la vio
                        </button>
                        <button className="danger" onClick={() => void deletePost(post.id)}>
                          Eliminar
                        </button>
                      </>
                    ) : null}
                  </div>
                </article>
              ))
            ) : (
              <p className="empty empty-card">Este perfil todavía no tiene publicaciones.</p>
            )}
          </div>
        </>
      );
    }

    if (section === "photos")
      return (
        <>
          <h2>Fotos</h2>
          <div className="media-grid">
            {photos.length ? (
              photos.map(post => (
                <figure className="media-item" key={post.id}>
                  <img
                    src={post.mediaUrl ?? ""}
                    alt="Foto publicada"
                    onClick={() => window.open(post.mediaUrl ?? "", "_blank")}
                  />
                  <figcaption>{post.viewCount ?? 0} vistas</figcaption>
                </figure>
              ))
            ) : (
              <p className="empty">No hay fotos publicadas.</p>
            )}
          </div>
        </>
      );

    if (section === "videos")
      return (
        <>
          <h2>Videos</h2>
          <div className="media-grid">
            {videos.length ? (
              videos.map(post => (
                <figure className="media-item" key={post.id}>
                  <video
                    src={post.mediaUrl ?? ""}
                    controls
                    playsInline
                    preload="metadata"
                    onPlay={() => void recordVideoPlay(post.id)}
                  />
                  <figcaption>
                    {post.viewCount ?? 0} vistas · {post.playCount ?? 0} reproducciones
                  </figcaption>
                </figure>
              ))
            ) : (
              <p className="empty">No hay videos publicados.</p>
            )}
          </div>
        </>
      );

    if (section === "search")
      return (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">FEED PÚBLICO</p>
              <h2>Buscar publicaciones</h2>
            </div>
          </div>
          <input
            className="user-search"
            value={postSearch}
            onChange={event => setPostSearch(event.target.value)}
            placeholder="Buscar por texto o autor..."
          />
          {postSearch.trim().length < 2 ? (
            <p className="empty">Escribe al menos dos caracteres.</p>
          ) : postSearchQuery.isFetching ? (
            <p className="empty">Buscando publicaciones...</p>
          ) : searchedPosts.length ? (
            searchedPosts.map(renderPost)
          ) : (
            <p className="empty empty-card">No encontramos publicaciones.</p>
          )}
        </>
      );

    if (section === "users")
      return (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">RED FACEHOT</p>
              <h2>Buscar usuarios</h2>
            </div>
          </div>
          {!auth.isAuthenticated ? (
            <div className="empty empty-card">
              <p>Inicia sesión con Manus para buscar personas y enviar mensajes.</p>
              <button className="primary" onClick={startLogin}>
                Iniciar sesión
              </button>
            </div>
          ) : (
            <>
              <input
                className="user-search"
                value={userSearch}
                onChange={event => setUserSearch(event.target.value)}
                placeholder="Buscar por nombre, usuario o correo..."
              />
              <div className="user-results">
                {(userSearch.trim().length > 1 ? usersQuery.isFetching : allUsersQuery.isFetching) ? (
                  <p className="empty">Cargando usuarios...</p>
                ) : (userSearch.trim().length > 1 ? usersQuery.data : allUsersQuery.data)?.length ? (
                  (userSearch.trim().length > 1 ? usersQuery.data : allUsersQuery.data)?.map(foundUser => {
                    const name = foundUser.profileName ?? foundUser.name ?? "Usuario FaceHot";
                    return (
                      <article className="profile-card user-result" key={foundUser.openId}>
                        <button
                          className="profile-link"
                          style={{ margin: 0, flex: 1 }}
                          onClick={() => selectSection("profile", foundUser.openId)}
                        >
                          <div className="avatar">
                            {foundUser.avatarUrl ? <img src={foundUser.avatarUrl} alt="" /> : name.slice(0, 1).toUpperCase()}
                          </div>
                          <div>
                            <strong>{name}</strong>
                            <p>{foundUser.email ?? "Cuenta Manus"}</p>
                          </div>
                        </button>
                        <button
                          className="outline"
                          onClick={() => {
                            setSelectedUser(foundUser);
                            selectSection("chat");
                          }}
                        >
                          Mensaje
                        </button>
                      </article>
                    );
                  })
                ) : (
                  <p className="empty">Todavía no hay otros usuarios.</p>
                )}
              </div>
            </>
          )}
        </>
      );

    if (section === "chat")
      return (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">CANAL PRIVADO</p>
              <h2>Mensajes</h2>
            </div>
            {!auth.isAuthenticated ? (
              <button className="outline" onClick={startLogin}>
                Iniciar sesión
              </button>
            ) : null}
          </div>
          {!auth.isAuthenticated ? (
            <div className="empty empty-card">Inicia sesión con Manus para usar los mensajes privados.</div>
          ) : (
            <div className="chat-layout">
              <aside className="conversation-list">
                <h3>Conversaciones</h3>
                {conversationsQuery.data?.length ? (
                  conversationsQuery.data.map(conversation => {
                    const name =
                      conversation.user.profileName ?? conversation.user.name ?? conversation.user.email ?? "Usuario";
                    return (
                      <button
                        className={selectedUser?.openId === conversation.user.openId ? "conversation active" : "conversation"}
                        key={conversation.user.openId}
                        onClick={() => setSelectedUser(conversation.user)}
                      >
                        <strong>{name}</strong>
                        <span>{conversation.lastMessage?.text?.slice(0, 34) ?? "Nueva conversación"}</span>
                      </button>
                    );
                  })
                ) : (
                  <p className="empty">Todavía no tienes conversaciones.</p>
                )}
                <h3 className="available-users-title">Personas disponibles</h3>
                {availableUsers.length ? (
                  availableUsers.map(person => {
                    const name = person.profileName ?? person.name ?? "Usuario";
                    return (
                      <button
                        className={selectedUser?.openId === person.openId ? "conversation active" : "conversation"}
                        key={person.openId}
                        onClick={() => setSelectedUser(person)}
                      >
                        <strong>{name}</strong>
                        <span>Iniciar conversación</span>
                      </button>
                    );
                  })
                ) : (
                  <p className="empty">No hay otros usuarios disponibles.</p>
                )}
              </aside>
              <section className="chat-window">
                {selectedUser ? (
                  <>
                    <button
                      className="chat-header chat-header-link"
                      onClick={() => selectSection("profile", selectedUser.openId)}
                    >
                      <div className="avatar">
                        {selectedUser.avatarUrl ? (
                          <img src={selectedUser.avatarUrl} alt="" />
                        ) : (
                          (selectedUser.profileName ?? selectedUser.name ?? selectedUser.email ?? "U")
                            .slice(0, 1)
                            .toUpperCase()
                        )}
                      </div>
                      <strong>{selectedUser.profileName ?? selectedUser.name ?? selectedUser.email ?? "Usuario"}</strong>
                    </button>
                    <div className="message-list">
                      {messagesQuery.data?.length ? (
                        messagesQuery.data.map(message => (
                          <p
                            className={message.senderOpenId === auth.user?.openId ? "message outgoing" : "message"}
                            key={message.id}
                          >
                            {message.text}
                            <small>{timeAgo(timestamp(message.createdAt))}</small>
                          </p>
                        ))
                      ) : (
                        <p className="empty">Escribe el primer mensaje.</p>
                      )}
                    </div>
                    <form className="comment-form" onSubmit={sendMessage}>
                      <input
                        value={messageDraft}
                        onChange={event => setMessageDraft(event.target.value)}
                        placeholder="Escribe un mensaje..."
                      />
                      <button className="primary" disabled={sendMessageMutation.isPending}>
                        Enviar
                      </button>
                    </form>
                  </>
                ) : (
                  <p className="empty" style={{ padding: "18px" }}>
                    Selecciona una conversación o un usuario de la lista.
                  </p>
                )}
              </section>
            </div>
          )}
        </>
      );

    return (
      <>
        <div className="section-heading">
          <div>
            <p className="eyebrow">FEED EN VIVO</p>
            <h2>Últimas publicaciones</h2>
          </div>
          <div className="feed-tools">
            <button
              className="outline icon-button"
              aria-label="Actualizar feed"
              title="Actualizar feed"
              onClick={() => void postsQuery.refetch()}
              disabled={postsQuery.isFetching}
            >
              <RefreshCw size={17} className={postsQuery.isFetching ? "spinning" : ""} />
              <span>Actualizar</span>
            </button>
            <button className="outline" onClick={() => setCreatePanelOpen(true)}>
              Nueva publicación
            </button>
          </div>
        </div>
        {posts.length ? (
          posts.map(renderPost)
        ) : (
          <div className="empty empty-card">Todavía no hay publicaciones. Crea la primera.</div>
        )}
      </>
    );
  };

  const selectedViewPostOwned = Boolean(
    selectedViewPostId && posts.some(post => post.id === selectedViewPostId && post.authorKey === authorKey)
  );

  return (
    <div
      className="facehot-app"
      onTouchStart={event => {
        if (event.touches.length === 1) touchStartY.current = event.touches[0].clientY;
      }}
      onTouchEnd={event => {
        if (touchStartY.current === null || event.changedTouches.length !== 1) return;
        const delta = event.changedTouches[0].clientY - touchStartY.current;
        touchStartY.current = null;
        if (Math.abs(delta) < 55) return;
        if (delta > 0 && window.scrollY < 8) setTopPanelOpen(true);
        if (delta < 0 && topPanelOpen) setTopPanelOpen(false);
      }}
    >
      <div className={`top-curtain ${topPanelOpen ? "open" : ""}`} aria-hidden={!topPanelOpen}>
        <div className="curtain-handle" />
        <div className="curtain-label">FACEHOT // EXPLORAR</div>
        <h3>{displayName}</h3>
        <div className="curtain-links">
          {(["feed", "profile", "search", "photos", "videos", "users", "chat"] as Section[]).map(item => (
            <button key={item} onClick={() => selectSection(item)}>
              {item === "feed"
                ? "Inicio"
                : item === "profile"
                  ? "Mi perfil"
                  : item === "search"
                    ? "Buscar"
                    : item === "photos"
                      ? "Fotos"
                      : item === "videos"
                        ? "Videos"
                        : item === "users"
                          ? "Usuarios"
                          : "Chat"}
            </button>
          ))}
        </div>
        <button className="curtain-close" onClick={() => setTopPanelOpen(false)}>
          Cerrar panel ↑
        </button>
      </div>

      <header className="app-header">
        <div className="header-actions">
          <button
            className="icon-button outline"
            aria-label="Volver"
            title="Volver"
            onClick={goBack}
            disabled={!sectionHistory.length}
          >
            <ArrowLeft size={18} />
          </button>
          <button className="icon-button outline" aria-label="Ir al inicio" title="Ir al inicio" onClick={goHome}>
            <HomeIcon size={18} />
          </button>
          <button onClick={() => setCreatePanelOpen(true)}>Crear</button>
        </div>
        <button className="brand brand-button" onClick={goHome} aria-label="Ir al inicio de FaceHot">
          <span className="brand-mark">FH</span>
          <span>FaceHot</span>
        </button>
        <button onClick={() => setTopPanelOpen(true)}>Menú ↓</button>
      </header>

      {!auth.isAuthenticated && (guestToken || readGuestToken()) ? (
        <div className="guest-session-notice">
          <div>
            <strong>Hay una cuenta visitante existente: {guestName || "tu perfil"}.</strong>
            <span>
              En este dispositivo se recupera automáticamente. Para entrar desde otro dispositivo, necesitas el código de
              recuperación.
            </span>
          </div>
          <button className="outline" onClick={() => setCreatePanelOpen(true)}>
            Ver acceso
          </button>
        </div>
      ) : null}

      <main className="content">{renderContent()}</main>

      {selectedViewPostOwned ? (
        <div className="overlay viewers-overlay" onClick={() => setSelectedViewPostId(null)}>
          <section className="viewers-modal" onClick={event => event.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <p className="eyebrow">SOLO TÚ PUEDES VER ESTO</p>
                <h3>Personas que vieron esta publicación</h3>
              </div>
              <button
                className="icon-button"
                aria-label="Cerrar espectadores"
                onClick={() => setSelectedViewPostId(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="viewers-panel">
              {viewersQuery.isFetching ? (
                <p className="empty">Cargando espectadores...</p>
              ) : viewersQuery.isError ? (
                <p className="empty">No se pudieron cargar los espectadores.</p>
              ) : viewers.length ? (
                viewers.map(viewer => (
                  <button
                    className="viewer-row"
                    key={viewer.viewerKey}
                    onClick={() => {
                      if (viewer.viewerOpenId) {
                        selectSection("profile", viewer.viewerOpenId);
                        setSelectedViewPostId(null);
                      }
                    }}
                  >
                    <span className="avatar">
                      {viewer.viewerAvatarUrl ? (
                        <img src={viewer.viewerAvatarUrl} alt="" />
                      ) : (
                        (viewer.viewerName ?? "Visitante").slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span>
                      <strong>{viewer.viewerName ?? "Visitante"}</strong>
                      <small>
                        {viewer.viewerOpenId ? "Ver perfil" : displayPlace(viewer.viewerLocation) || "Ubicación no disponible"}
                      </small>
                    </span>
                  </button>
                ))
              ) : (
                <p className="empty">Todavía no hay espectadores registrados.</p>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {createPanelOpen ? (
        <div className="overlay" onClick={() => setCreatePanelOpen(false)}>
          <section className="create-drawer" onClick={event => event.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <p className="eyebrow">NUEVA SEÑAL</p>
                <h2>Crear publicación</h2>
              </div>
              <button onClick={() => setCreatePanelOpen(false)}>Cerrar</button>
            </div>
            <form onSubmit={publish}>
              {!auth.isAuthenticated ? (
                <>
                  <div className="publish-warning" role="note">
                    <strong>Antes de publicar</strong>
                    <p>
                      Tu nombre o apodo será visible en la publicación. Crear un perfil con nombre no comprueba quién eres
                      en la vida real. Necesitarás el código de recuperación para administrar tus publicaciones si cambias
                      de dispositivo.
                    </p>
                    <p>No escribas información privada. Si vuelves en este dispositivo, FaceHot reconocerá el perfil guardado.</p>
                  </div>
                  <details className="guest-identity" open={!guestToken}>
                    <summary>
                      <Camera size={15} /> Perfil visitante · {guestName || "crear o recuperar"}
                    </summary>
                    <input
                      value={guestName}
                      onChange={event => {
                        setGuestName(event.target.value);
                        setGuestProfileDirty(true);
                      }}
                      placeholder="Nombre o apodo"
                      required
                    />
                    <input
                      value={guestLocation}
                      onChange={event => {
                        setGuestLocation(event.target.value);
                        setGuestProfileDirty(true);
                      }}
                      placeholder="Localidad o departamento (opcional)"
                      maxLength={120}
                    />
                    <small>
                      No pedimos GPS ni enviamos tu IP a un servicio de ubicación. El país solo aparece si la plataforma
                      lo proporciona.
                    </small>
                    <label className="icon-button outline avatar-picker" title="Añadir o cambiar foto">
                      <Camera size={17} />
                      <span>{guestAvatar ? "Cambiar foto" : "Añadir foto"}</span>
                      <input type="file" accept="image/*" onChange={handleGuestAvatar} />
                    </label>
                    {guestToken ? (
                      <button
                        type="button"
                        className="outline"
                        disabled={updateGuestProfileMutation.isPending}
                        onClick={() => void saveGuestIdentity()}
                      >
                        Guardar cambios del perfil
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="primary"
                        disabled={createGuestProfileMutation.isPending}
                        onClick={() => void createGuestIdentity()}
                      >
                        {createGuestProfileMutation.isPending ? "Creando perfil..." : "Crear perfil antes de publicar"}
                      </button>
                    )}
                    {!guestToken ? (
                      <div className="guest-recovery">
                        <input
                          value={recoveryCode}
                          onChange={event => setRecoveryCode(event.target.value)}
                          placeholder="¿Ya tienes un código? Recupéralo"
                        />
                        <button
                          type="button"
                          className="outline"
                          disabled={guestProfileQuery.isFetching}
                          onClick={() => void guestProfileQuery.refetch()}
                        >
                          Recuperar
                        </button>
                      </div>
                    ) : null}
                    {guestProfileQuery.isError ? (
                      <small role="alert">No se encontró el perfil. Comprueba el código e inténtalo de nuevo.</small>
                    ) : null}
                  </details>
                  {guestToken && guestRecoveryCode ? (
                    <div className="recovery-code">
                      <small>
                        Tu código privado para recuperar y administrar el perfil: <code>{guestRecoveryCode}</code>
                      </small>
                      <button type="button" className="outline" onClick={() => void copyRecoveryCode()}>
                        Copiar código
                      </button>
                    </div>
                  ) : null}
                  {guestToken && guestRecoveryCode ? (
                    <label className="recovery-confirm">
                      <input
                        type="checkbox"
                        checked={recoveryConfirmed}
                        onChange={event => setRecoveryConfirmed(event.target.checked)}
                      />
                      Guardé el código o usaré este mismo dispositivo. Entiendo que el nombre por sí solo no permite
                      recuperar la cuenta.
                    </label>
                  ) : null}
                </>
              ) : null}
              <textarea
                value={draft}
                onChange={event => setDraft(event.target.value)}
                placeholder="¿Qué estás pensando?"
                rows={5}
              />
              <label className="file-picker">
                {file ? `Archivo: ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)` : "Añadir imagen o video (máx. 50 MB)"}
                <input type="file" accept="image/*,video/*" onChange={handleFile} />
              </label>
              {progress !== null ? (
                <div className="upload-progress">
                  <div>
                    <span>Subiendo publicación</span>
                    <strong>{progress}%</strong>
                  </div>
                  <div className="progress-track">
                    <div style={{ width: `${progress}%` }} />
                  </div>
                  <small>
                    Guardando en la nube<span className="loading-dots">...</span>
                  </small>
                </div>
              ) : null}
              <button
                className="publish-button"
                type="submit"
                disabled={
                  isUploading ||
                  createPostMutation.isPending ||
                  createGuestProfileMutation.isPending ||
                  updateGuestProfileMutation.isPending ||
                  (!auth.isAuthenticated && (!guestToken || !guestRecoveryCode || !recoveryConfirmed))
                }
              >
                {isUploading ? "Subiendo..." : "Publicar ahora"}
              </button>
            </form>
          </section>
        </div>
      ) : null}

      {showScrollTop ? (
        <button
          className="scroll-top icon-button"
          aria-label="Volver arriba"
          title="Volver arriba"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <ArrowUp size={20} />
        </button>
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          <span>✓</span>
          {toast}
        </div>
      ) : null}
    </div>
  );
}