import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { mediaTypeForFile, timeAgo } from "@/lib/facehot-utils";

type MediaType = "image" | "video";
type Comment = { id: string; authorKey: string; author: string; text: string; createdAt: Date | number };
type Viewer = { viewerKey: string; viewerOpenId?: string | null; viewerName?: string | null; viewerAvatarUrl?: string | null; createdAt: Date | number };
type Post = {
  id: string;
  authorKey: string;
  authorName: string;
  text: string;
  createdAt: Date | number;
  mediaType?: MediaType | null;
  mediaUrl?: string | null;
  likes: string[];
  comments: Comment[];
  viewCount?: number;
};
type Section = "feed" | "profile" | "photos" | "videos" | "users" | "chat" | "search";

const USER_KEY = "facehot-web-user-v1";
const AUTHOR_KEY = "facehot-web-author-key-v1";
const GUEST_TOKEN_KEY = "facehot-web-guest-token-v1";
const defaultUser = { name: "Usuario local", avatar: "" };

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
    const key = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(AUTHOR_KEY, key);
    return key;
  } catch {
    return `guest-${Date.now()}`;
  }
}

function readGuestToken() {
  try { return localStorage.getItem(GUEST_TOKEN_KEY) ?? ""; } catch { return ""; }
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function timestamp(value: Date | number) {
  return value instanceof Date ? value.getTime() : value;
}

export default function Home() {
  const auth = useAuth();
  const user = useMemo(readUser, []);
  const [localAuthorKey, setLocalAuthorKey] = useState(readAuthorKey);
  const authorKey = auth.user?.openId ?? localAuthorKey;
  const [guestToken, setGuestToken] = useState(readGuestToken);
  const [guestName, setGuestName] = useState(user.name === "Usuario local" ? "" : user.name);
  const [guestAvatar, setGuestAvatar] = useState(user.avatar || "");
  const [recoveryCode, setRecoveryCode] = useState("");
  const displayName = auth.user?.name ?? guestName;
  const utils = trpc.useUtils();
  const postsQuery = trpc.facehot.list.useQuery();
  const createPostMutation = trpc.facehot.createPost.useMutation();
  const updatePostMutation = trpc.facehot.updatePost.useMutation();
  const deletePostMutation = trpc.facehot.deletePost.useMutation();
  const commentMutation = trpc.facehot.addComment.useMutation();
  const likeMutation = trpc.facehot.toggleLike.useMutation();
  const recordViewMutation = trpc.facehot.recordView.useMutation();
  const updateProfileMutation = trpc.facehot.updateProfile.useMutation();
  const saveGuestProfileMutation = trpc.facehot.saveGuestProfile.useMutation();
  const [userSearch, setUserSearch] = useState("");
  const [postSearch, setPostSearch] = useState("");
  const [selectedProfileOpenId, setSelectedProfileOpenId] = useState<string | null>(null);
  const [selectedViewPostId, setSelectedViewPostId] = useState<string | null>(null);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileAvatarDraft, setProfileAvatarDraft] = useState<string | undefined>();
  const [selectedUser, setSelectedUser] = useState<{ openId: string; name: string | null; profileName?: string | null; avatarUrl?: string | null; email: string | null } | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const usersQuery = trpc.facehot.searchUsers.useQuery(
    { query: userSearch },
    { enabled: auth.isAuthenticated && userSearch.trim().length > 1 },
  );
  const conversationsQuery = trpc.facehot.conversations.useQuery(undefined, {
    enabled: auth.isAuthenticated,
    refetchInterval: 8000,
  });
  const messagesQuery = trpc.facehot.messages.useQuery(
    { otherOpenId: selectedUser?.openId ?? "" },
    { enabled: auth.isAuthenticated && Boolean(selectedUser), refetchInterval: 5000 },
  );
  const sendMessageMutation = trpc.facehot.sendMessage.useMutation();
  const postSearchQuery = trpc.facehot.searchPosts.useQuery({ query: postSearch }, { enabled: postSearch.trim().length > 1 });
  const profileQuery = trpc.facehot.profile.useQuery(
    { openId: selectedProfileOpenId ?? auth.user?.openId ?? "" },
    { enabled: Boolean(selectedProfileOpenId ?? auth.user?.openId) },
  );
  const viewersQuery = trpc.facehot.viewers.useQuery(
    { postId: selectedViewPostId ?? "" },
    { enabled: Boolean(selectedViewPostId) },
  );
  const guestProfileQuery = trpc.facehot.guestProfile.useQuery(
    { accessToken: recoveryCode.trim() },
    { enabled: recoveryCode.trim().length > 20 },
  );
  const [section, setSection] = useState<Section>("feed");
  const [topPanelOpen, setTopPanelOpen] = useState(false);
  const [createPanelOpen, setCreatePanelOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const touchStartY = useRef<number | null>(null);

  const posts = (postsQuery.data ?? []) as Post[];
  const searchedPosts = (postSearchQuery.data ?? []) as Post[];
  const viewers = (viewersQuery.data ?? []) as Viewer[];

  useEffect(() => {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!posts.length) return;
    void Promise.all(posts.map(post => recordViewMutation.mutateAsync({ postId: post.id, viewerKey: authorKey })));
  }, [posts, authorKey]);

  useEffect(() => {
    const profile = profileQuery.data?.user;
    if (!profile) return;
    setProfileNameDraft(profile.profileName ?? profile.name ?? "Usuario FaceHot");
    setProfileAvatarDraft(profile.avatarUrl ?? undefined);
  }, [profileQuery.data?.user]);

  useEffect(() => {
    const profile = guestProfileQuery.data;
    if (!profile) return;
    localStorage.setItem(GUEST_TOKEN_KEY, profile.accessToken);
    localStorage.setItem(AUTHOR_KEY, profile.accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify({ name: profile.profileName, avatar: profile.avatarUrl ?? "" }));
    setGuestToken(profile.accessToken);
    setLocalAuthorKey(profile.accessToken);
    setGuestName(profile.profileName);
    setGuestAvatar(profile.avatarUrl ?? "");
    setRecoveryCode("");
    showToast("Perfil visitante recuperado");
  }, [guestProfileQuery.data]);

  const photos = useMemo(() => posts.filter((post) => post.mediaType === "image"), [posts]);
  const videos = useMemo(() => posts.filter((post) => post.mediaType === "video"), [posts]);
  const profilePosts = useMemo(() => posts.filter((post) => post.authorKey === authorKey), [posts, authorKey]);

  const showToast = (message: string) => setToast(message);

  const selectSection = (next: Section) => {
    setSection(next);
    setTopPanelOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] ?? null);
  };

  const handleProfileAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setProfileAvatarDraft(await readFile(selected));
  };

  const handleGuestAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setGuestAvatar(await readFile(selected));
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!auth.isAuthenticated || !profileNameDraft.trim()) return;
    try {
      await updateProfileMutation.mutateAsync({ profileName: profileNameDraft.trim(), avatarUrl: profileAvatarDraft });
      await profileQuery.refetch();
      showToast("Perfil actualizado");
    } catch (error) {
      console.error(error);
      showToast("No se pudo actualizar el perfil");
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

    setProgress(0);
    const selectedFile = file;
    let mediaUrl: string | undefined;
    let mediaType: MediaType | undefined;

    try {
      if (!auth.isAuthenticated) {
        const savedGuest = await saveGuestProfileMutation.mutateAsync({ accessToken: guestToken || undefined, profileName: guestName.trim(), avatarUrl: guestAvatar || undefined });
        localStorage.setItem(GUEST_TOKEN_KEY, savedGuest.accessToken);
        localStorage.setItem(AUTHOR_KEY, savedGuest.accessToken);
        localStorage.setItem(USER_KEY, JSON.stringify({ name: guestName.trim(), avatar: guestAvatar }));
        setGuestToken(savedGuest.accessToken);
        setLocalAuthorKey(savedGuest.accessToken);
      }
      if (selectedFile) {
        mediaType = mediaTypeForFile(selectedFile.type) ?? "image";
        mediaUrl = await readFile(selectedFile);
      }

      await new Promise<void>((resolve) => {
        let value = 0;
        const timer = window.setInterval(() => {
          value = Math.min(100, value + 20);
          setProgress(value);
          if (value >= 100) {
            window.clearInterval(timer);
            resolve();
          }
        }, 90);
      });

      await createPostMutation.mutateAsync({
        id: `post-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        authorKey,
        authorName: displayName,
        text: draft.trim(),
        mediaType,
        mediaUrl,
      });
      await utils.facehot.list.invalidate();
      setDraft("");
      setFile(null);
      setProgress(null);
      setCreatePanelOpen(false);
      showToast("Se publicó correctamente en la nube");
    } catch (error) {
      console.error(error);
      setProgress(null);
      showToast("No se pudo guardar la publicación");
    }
  };

  const toggleLike = async (postId: string) => {
    try {
      await likeMutation.mutateAsync({ postId, authorKey });
      await utils.facehot.list.invalidate();
    } catch (error) {
      console.error(error);
      showToast("No se pudo actualizar el like");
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
        authorName: displayName,
        text,
      });
      setCommentDrafts((current) => ({ ...current, [postId]: "" }));
      await utils.facehot.list.invalidate();
    } catch (error) {
      console.error(error);
      showToast("No se pudo guardar el comentario");
    }
  };

  const deletePost = async (postId: string) => {
    if (!window.confirm("¿Eliminar esta publicación?")) return;
    try {
      await deletePostMutation.mutateAsync({ postId, authorKey });
      await utils.facehot.list.invalidate();
      showToast("Publicación eliminada");
    } catch (error) {
      console.error(error);
      showToast("No se pudo eliminar la publicación");
    }
  };

  const saveEdit = async (postId: string) => {
    try {
      await updatePostMutation.mutateAsync({ postId, authorKey, text: editingText.trim() });
      await utils.facehot.list.invalidate();
      setEditingId(null);
      showToast("Publicación actualizada");
    } catch (error) {
      console.error(error);
      showToast("No se pudo actualizar la publicación");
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
      showToast("No se pudo enviar el mensaje");
    }
  };

  const renderPost = (post: Post) => {
    const liked = post.likes.includes(authorKey);
    const canEdit = post.authorKey === authorKey;
    return (
      <article className="post-card" key={post.id}>
          <button className="post-meta profile-link" onClick={() => { setSelectedProfileOpenId(post.authorKey); setSection("profile"); }}>
            <div className="avatar">{post.authorName.slice(0, 1).toUpperCase()}</div>
            <div><strong>{post.authorName}</strong><span>{timeAgo(timestamp(post.createdAt))}</span></div>
          </button>
        {editingId === post.id ? (
          <div className="edit-area">
            <textarea value={editingText} onChange={(event) => setEditingText(event.target.value)} />
            <div className="inline-actions"><button className="primary" onClick={() => saveEdit(post.id)}>Guardar</button><button onClick={() => setEditingId(null)}>Cancelar</button></div>
          </div>
        ) : post.text ? <p className="post-text">{post.text}</p> : null}
        {post.mediaUrl && post.mediaType === "image" ? <img className="post-media" src={post.mediaUrl} alt={`Imagen de ${post.authorName}`} /> : null}
        {post.mediaUrl && post.mediaType === "video" ? <video className="post-media" src={post.mediaUrl} controls /> : null}
        <div className="post-actions">
          <span>{post.likes.length} Me gusta · {post.comments.length} Comentarios · <button className="views-link" onClick={() => setSelectedViewPostId(selectedViewPostId === post.id ? null : post.id)}>{post.viewCount ?? 0} vistas</button></span>
          <div className="action-buttons">
            <button className={liked ? "liked" : ""} onClick={() => toggleLike(post.id)}>{liked ? "Ya no me gusta" : "Me gusta"}</button>
            <button onClick={() => setOpenComments((current) => ({ ...current, [post.id]: !current[post.id] }))}>Comentar</button>
            {canEdit ? <><button onClick={() => { setEditingId(post.id); setEditingText(post.text); }}>Editar</button><button className="danger" onClick={() => deletePost(post.id)}>Eliminar</button></> : null}
          </div>
        </div>
        {openComments[post.id] ? (
          <div className="comments">
            {post.comments.map((comment) => <p key={comment.id}><strong>{comment.author}</strong> {comment.text}</p>)}
            <form onSubmit={(event) => { event.preventDefault(); void addComment(post.id); }} className="comment-form">
              <input value={commentDrafts[post.id] ?? ""} onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="Escribe un comentario..." />
              <button className="primary" type="submit">Enviar</button>
            </form>
          </div>
        ) : null}
        {selectedViewPostId === post.id ? <div className="viewers-panel"><strong>Personas que vieron esta publicación</strong>{viewersQuery.isFetching ? <p className="empty">Cargando espectadores...</p> : viewers.length ? viewers.map(viewer => <button className="viewer-row" key={viewer.viewerKey} onClick={() => { if (viewer.viewerOpenId) { setSelectedProfileOpenId(viewer.viewerOpenId); setSection("profile"); setSelectedViewPostId(null); } }}><span className="avatar">{viewer.viewerAvatarUrl ? <img src={viewer.viewerAvatarUrl} alt="" /> : (viewer.viewerName ?? "Visitante").slice(0, 1).toUpperCase()}</span><span><strong>{viewer.viewerName ?? "Visitante"}</strong><small>{viewer.viewerOpenId ? "Ver perfil" : "Visitante sin cuenta"}</small></span></button>) : <p className="empty">Todavía no hay espectadores registrados.</p>}</div> : null}
      </article>
    );
  };

  const renderContent = () => {
    if (postsQuery.isLoading) return <div className="empty empty-card">Conectando con la nube...</div>;
    if (postsQuery.isError) return <div className="empty empty-card">No se pudo conectar con la base de datos. Intenta recargar.</div>;
    if (section === "profile") {
      const profile = profileQuery.data;
      const profileUser = profile?.user;
      const profilePosts = (profile?.posts ?? []) as Post[];
      const isOwnProfile = Boolean(auth.user?.openId && auth.user.openId === (selectedProfileOpenId ?? auth.user.openId));
      return <>
        <div className="profile-hero"><div className="profile-avatar">{profileUser?.avatarUrl ? <img src={profileUser.avatarUrl} alt="Foto de perfil" /> : <span>{(profileUser?.profileName ?? profileUser?.name ?? displayName).slice(0, 1).toUpperCase()}</span>}</div><div className="profile-info"><p className="eyebrow">PERFIL FACEHOT</p><h2>{profileUser?.profileName ?? profileUser?.name ?? displayName}</h2><p>{profileUser?.email ?? "Perfil público"} · {profilePosts.length} publicaciones</p></div>{!isOwnProfile && profileUser && auth.isAuthenticated ? <button className="outline" onClick={() => { setSelectedUser({ openId: profileUser.openId, name: profileUser.profileName ?? profileUser.name, email: profileUser.email }); setSection("chat"); }}>Enviar mensaje</button> : null}</div>
        {isOwnProfile && auth.isAuthenticated ? <form className="profile-editor" onSubmit={saveProfile}><input value={profileNameDraft} onChange={(event) => setProfileNameDraft(event.target.value)} placeholder="Tu nombre público" /><label className="file-picker">{profileAvatarDraft ? "Foto seleccionada" : "Añadir foto opcional"}<input type="file" accept="image/*" onChange={handleProfileAvatar} /></label><button className="primary" disabled={updateProfileMutation.isPending}>Guardar perfil</button></form> : null}
        <h3 className="profile-posts-title">Publicaciones</h3><div className="profile-collage">{profilePosts.length ? profilePosts.map(post => <article className="collage-tile" key={post.id}>{post.mediaUrl && post.mediaType === "image" ? <img src={post.mediaUrl} alt="Publicación" /> : post.mediaUrl && post.mediaType === "video" ? <video src={post.mediaUrl} controls /> : <div className="collage-text">{post.text || "Publicación multimedia"}</div>}<div className="collage-actions"><button onClick={() => toggleLike(post.id)}>{post.likes.includes(authorKey) ? "♥" : "♡"} {post.likes.length}</button><button onClick={() => { setOpenComments(current => ({ ...current, [post.id]: true })); }}>{post.comments.length} comentarios</button><button onClick={() => setSelectedViewPostId(selectedViewPostId === post.id ? null : post.id)}>{post.viewCount ?? 0} vistas</button></div>{selectedViewPostId === post.id ? <div className="viewers-panel">{viewersQuery.isFetching ? <p className="empty">Cargando espectadores...</p> : viewers.length ? viewers.map(viewer => <button className="viewer-row" key={viewer.viewerKey} onClick={() => { if (viewer.viewerOpenId) { setSelectedProfileOpenId(viewer.viewerOpenId); setSection("profile"); setSelectedViewPostId(null); } }}><span className="avatar">{viewer.viewerAvatarUrl ? <img src={viewer.viewerAvatarUrl} alt="" /> : (viewer.viewerName ?? "Visitante").slice(0, 1).toUpperCase()}</span><span><strong>{viewer.viewerName ?? "Visitante"}</strong><small>{viewer.viewerOpenId ? "Ver perfil" : "Visitante sin cuenta"}</small></span></button>) : <p className="empty">Todavía no hay espectadores registrados.</p>}</div> : null}</article>) : <p className="empty empty-card">Este perfil todavía no tiene publicaciones.</p>}</div>
      </>;
    }
    if (section === "photos") return <><h2>Fotos</h2><div className="media-grid">{photos.length ? photos.map((post) => <img key={post.id} src={post.mediaUrl ?? ""} alt="Foto publicada" onClick={() => window.open(post.mediaUrl ?? "", "_blank")} />) : <p className="empty">No hay fotos publicadas.</p>}</div></>;
    if (section === "videos") return <><h2>Videos</h2><div className="media-grid">{videos.length ? videos.map((post) => <video key={post.id} src={post.mediaUrl ?? ""} controls />) : <p className="empty">No hay videos publicados.</p>}</div></>;
    if (section === "search") return <><div className="section-heading"><div><p className="eyebrow">FEED PÚBLICO</p><h2>Buscar publicaciones</h2></div></div><input className="user-search" value={postSearch} onChange={(event) => setPostSearch(event.target.value)} placeholder="Buscar por texto o autor..." />{postSearch.trim().length < 2 ? <p className="empty">Escribe al menos dos caracteres.</p> : postSearchQuery.isFetching ? <p className="empty">Buscando publicaciones...</p> : searchedPosts.length ? searchedPosts.map(renderPost) : <p className="empty empty-card">No encontramos publicaciones.</p>}</>;
    if (section === "users") return <>
      <div className="section-heading"><div><p className="eyebrow">RED FACEHOT</p><h2>Buscar usuarios</h2></div></div>
      {!auth.isAuthenticated ? <div className="empty empty-card"><p>Inicia sesión con Manus para buscar personas y enviar mensajes.</p><button className="primary" onClick={startLogin}>Iniciar sesión</button></div> : <>
        <input className="user-search" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Buscar por nombre, usuario o correo..." />
        <div className="user-results">{usersQuery.isFetching ? <p className="empty">Buscando...</p> : usersQuery.data?.length ? usersQuery.data.map(foundUser => { const name = foundUser.profileName ?? foundUser.name ?? "Usuario FaceHot"; return <article className="profile-card user-result" key={foundUser.openId}><div className="avatar">{foundUser.avatarUrl ? <img src={foundUser.avatarUrl} alt="" /> : name.slice(0, 1).toUpperCase()}</div><div><strong>{name}</strong><p>{foundUser.email ?? "Cuenta Manus"}</p></div><button className="outline" onClick={() => { setSelectedUser(foundUser); setSection("chat"); }}>Mensaje</button></article>; }) : <p className="empty">Escribe al menos dos caracteres para buscar.</p>}</div>
      </>}
    </>;
    if (section === "chat") return <>
      <div className="section-heading"><div><p className="eyebrow">CANAL PRIVADO</p><h2>Mensajes</h2></div>{!auth.isAuthenticated ? <button className="outline" onClick={startLogin}>Iniciar sesión</button> : null}</div>
      {!auth.isAuthenticated ? <div className="empty empty-card">Inicia sesión con Manus para usar los mensajes privados.</div> : <div className="chat-layout">
        <aside className="conversation-list"><h3>Conversaciones</h3>{conversationsQuery.data?.length ? conversationsQuery.data.map(conversation => { const name = conversation.user.profileName ?? conversation.user.name ?? conversation.user.email ?? "Usuario"; return <button className={selectedUser?.openId === conversation.user.openId ? "conversation active" : "conversation"} key={conversation.user.openId} onClick={() => setSelectedUser(conversation.user)}><strong>{name}</strong><span>{conversation.lastMessage?.text?.slice(0, 34) ?? "Nueva conversación"}</span></button>; }) : <p className="empty">Todavía no tienes conversaciones.</p>}</aside>
        <section className="chat-window">{selectedUser ? <><div className="chat-header"><div className="avatar">{selectedUser.avatarUrl ? <img src={selectedUser.avatarUrl} alt="" /> : (selectedUser.profileName ?? selectedUser.name ?? selectedUser.email ?? "U").slice(0, 1).toUpperCase()}</div><strong>{selectedUser.profileName ?? selectedUser.name ?? selectedUser.email ?? "Usuario"}</strong></div><div className="message-list">{messagesQuery.data?.length ? messagesQuery.data.map(message => <p className={message.senderOpenId === auth.user?.openId ? "message outgoing" : "message"} key={message.id}>{message.text}<small>{timeAgo(timestamp(message.createdAt))}</small></p>) : <p className="empty">Escribe el primer mensaje.</p>}</div><form className="comment-form" onSubmit={sendMessage}><input value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} placeholder="Escribe un mensaje..." /><button className="primary" disabled={sendMessageMutation.isPending}>Enviar</button></form></> : <p className="empty">Selecciona una conversación o busca un usuario.</p>}</section>
      </div>}
    </>;
    return <><div className="section-heading"><div><p className="eyebrow">FEED EN VIVO</p><h2>Últimas publicaciones</h2></div><button className="outline" onClick={() => setCreatePanelOpen(true)}>Nueva publicación</button></div>{posts.length ? posts.map(renderPost) : <div className="empty empty-card">Todavía no hay publicaciones. Crea la primera.</div>}</>;
  };

  return (
    <div className="facehot-app" onTouchStart={(event) => { if (event.touches.length === 1) touchStartY.current = event.touches[0].clientY; }} onTouchEnd={(event) => { if (touchStartY.current === null || event.changedTouches.length !== 1) return; const delta = event.changedTouches[0].clientY - touchStartY.current; touchStartY.current = null; if (Math.abs(delta) < 55) return; if (delta > 0 && window.scrollY < 8) setTopPanelOpen(true); if (delta < 0 && topPanelOpen) setTopPanelOpen(false); }}>
      <div className={`top-curtain ${topPanelOpen ? "open" : ""}`} aria-hidden={!topPanelOpen}>
        <div className="curtain-handle" />
        <div className="curtain-label">FACEHOT // EXPLORAR</div>
        <h3>{displayName}</h3>
        <div className="curtain-links">{(["feed", "profile", "search", "photos", "videos", "users", "chat"] as Section[]).map((item) => <button key={item} onClick={() => selectSection(item)}>{item === "feed" ? "Inicio" : item === "profile" ? "Mi perfil" : item === "search" ? "Buscar" : item === "photos" ? "Fotos" : item === "videos" ? "Videos" : item === "users" ? "Usuarios" : "Chat"}</button>)}</div>
        <button className="curtain-close" onClick={() => setTopPanelOpen(false)}>Cerrar panel ↑</button>
      </div>
      <header className="app-header"><button onClick={() => setCreatePanelOpen(true)}>Crear</button><div className="brand"><span className="brand-mark">FH</span><span>FaceHot</span></div><button onClick={() => setTopPanelOpen(true)}>Menú ↓</button></header>
      <main className="content">{renderContent()}</main>
      {createPanelOpen ? <div className="overlay" onClick={() => setCreatePanelOpen(false)}><section className="create-drawer" onClick={(event) => event.stopPropagation()}><div className="drawer-head"><div><p className="eyebrow">NUEVA SEÑAL</p><h2>Crear publicación</h2></div><button onClick={() => setCreatePanelOpen(false)}>Cerrar</button></div><form onSubmit={publish}>{!auth.isAuthenticated ? <div className="guest-identity"><strong>Tu identidad de visitante</strong><small>No necesitas login para entrar. Solo elige cómo aparecerás al publicar.</small><input value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Nombre visible (obligatorio)" required /><label className="file-picker">{guestAvatar ? "Foto seleccionada" : "Foto opcional"}<input type="file" accept="image/*" onChange={handleGuestAvatar} /></label>{guestToken ? <small>Guarda tu código para recuperar este perfil en otro dispositivo: <code>{guestToken}</code></small> : <div className="guest-recovery"><input value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} placeholder="¿Ya tienes un código de recuperación?" /><button type="button" className="outline" onClick={() => void guestProfileQuery.refetch()}>Recuperar perfil</button></div>}</div> : null}<textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="¿Qué estás pensando?" rows={5} /><label className="file-picker">{file ? `Archivo: ${file.name}` : "Añadir imagen o video"}<input type="file" accept="image/*,video/*" onChange={handleFile} /></label>{progress !== null ? <div className="upload-progress"><div><span>Procesando publicación</span><strong>{progress}%</strong></div><div className="progress-track"><div style={{ width: `${progress}%` }} /></div><small>Guardando en la nube<span className="loading-dots">...</span></small></div> : null}<button className="publish-button" type="submit" disabled={createPostMutation.isPending || saveGuestProfileMutation.isPending}>Publicar ahora</button></form></section></div> : null}
      {toast ? <div className="toast" role="status"><span>✓</span>{toast}</div> : null}
    </div>
  );
}
