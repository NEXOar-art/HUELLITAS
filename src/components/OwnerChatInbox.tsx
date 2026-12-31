import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Camera,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageSquareText,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cacheChatPhoto } from '../lib/storage';
import {
  clampString,
  formatFullDate,
  formatRelativeDate,
  generateSecureRoomId,
} from '../lib/utils';
import {
  FIELD_LIMITS,
  PrivateChatMessage,
  PrivateChatThread,
} from '../types';
import { CameraCaptureModal } from './CameraCaptureModal';
import { ChatPhotoThumb } from './ChatPhotoThumb';

interface OwnerChatInboxProps {
  threads: PrivateChatThread[];
  uid: string;
  emailVerified: boolean;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  initialThreadId?: string | null;
}

export function OwnerChatInbox({
  threads,
  uid,
  emailVerified,
  onNotify,
  initialThreadId,
}: OwnerChatInboxProps) {
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
    initialThreadId ?? null
  );
  const [mobileShowDetail, setMobileShowDetail] = useState(Boolean(initialThreadId));
  const [messages, setMessages] = useState<PrivateChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteThread, setConfirmDeleteThread] = useState<PrivateChatThread | null>(
    null
  );

  const endRef = useRef<HTMLDivElement | null>(null);
  const localPhotoMapRef = useRef<Record<string, string>>({});

  // Auto-select first thread on desktop when threads load or selection vanishes
  useEffect(() => {
    if (threads.length === 0) {
      setSelectedThreadId(null);
      setMobileShowDetail(false);
      return;
    }
    if (initialThreadId && threads.some((t) => t.id === initialThreadId)) {
      setSelectedThreadId(initialThreadId);
      setMobileShowDetail(true);
      return;
    }
    if (!selectedThreadId || !threads.some((t) => t.id === selectedThreadId)) {
      setSelectedThreadId(threads[0].id);
    }
  }, [threads, initialThreadId, selectedThreadId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? null,
    [threads, selectedThreadId]
  );

  // Clear owner unread count whenever opening a thread with unread messages
  const activeUnreadForOwner = activeThread?.unreadForOwner ?? 0;
  useEffect(() => {
    if (!selectedThreadId || !emailVerified) return;
    if (activeUnreadForOwner > 0) {
      void updateDoc(doc(db, 'privateChats', selectedThreadId), {
        unreadForOwner: 0,
      }).catch(() => {
        // Non-fatal read-receipt race
      });
    }
  }, [selectedThreadId, activeUnreadForOwner, emailVerified]);

  // Live subscription to messages of the active thread
  useEffect(() => {
    if (!selectedThreadId) {
      setMessages([]);
      setLoadingMsgs(false);
      return;
    }
    setMessages([]);
    setLoadingMsgs(true);
    const q = query(
      collection(db, 'privateChats', selectedThreadId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: PrivateChatMessage[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PrivateChatMessage, 'id'>),
        }));
        setMessages(list);
        setLoadingMsgs(false);
      },
      (err) => {
        setLoadingMsgs(false);
        try {
          handleFirestoreError(
            err,
            OperationType.LIST,
            `privateChats/${selectedThreadId}/messages`
          );
        } catch {
          // Graceful recovery
        }
      }
    );
    return unsub;
  }, [selectedThreadId]);

  // Auto-scroll smoothly when new message arrives
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, selectedThreadId]);

  const handleSelectThread = (t: PrivateChatThread) => {
    setSelectedThreadId(t.id);
    setMobileShowDetail(true);
    setReplyText('');
    setPendingPhoto('');
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;

    if (!emailVerified) {
      onNotify(
        'Confirmá primero tu correo electrónico para responder mensajes privados.',
        'warning'
      );
      return;
    }

    const cleanText = clampString(replyText, FIELD_LIMITS.chatText);
    const hasPhoto = Boolean(pendingPhoto);

    if (!cleanText && !hasPhoto) {
      onNotify('Escribí una respuesta o sacá una foto antes de enviar.', 'info');
      return;
    }

    setSending(true);
    const messageId = generateSecureRoomId('msg');
    const photoId = hasPhoto ? generateSecureRoomId('ph') : '';
    const preview = clampString(
      cleanText || 'Foto enviada por la familia',
      FIELD_LIMITS.chatPreview
    );
    const nextUnreadFinder = Math.min(10000, (activeThread.unreadForFinder ?? 0) + 1);

    try {
      const batch = writeBatch(db);
      const threadRef = doc(db, 'privateChats', activeThread.id);
      const msgRef = doc(db, 'privateChats', activeThread.id, 'messages', messageId);

      batch.update(threadRef, {
        lastMessagePreview: preview,
        lastSenderRole: 'owner',
        hasPhoto: Boolean(activeThread.hasPhoto || hasPhoto),
        unreadForOwner: 0,
        unreadForFinder: nextUnreadFinder,
        updatedAt: serverTimestamp(),
      });

      if (hasPhoto && photoId) {
        cacheChatPhoto(photoId, pendingPhoto);
        localPhotoMapRef.current[photoId] = pendingPhoto;
        batch.set(doc(db, 'chatPhotos', photoId), {
          photoId,
          threadId: activeThread.id,
          petCode: activeThread.petCode,
          ownerId: uid,
          dataUrl: pendingPhoto,
          createdAt: serverTimestamp(),
        });
      }

      batch.set(msgRef, {
        threadId: activeThread.id,
        petCode: activeThread.petCode,
        ownerId: uid,
        senderRole: 'owner',
        senderName: `Familia de ${activeThread.petName}`,
        text: cleanText,
        hasPhoto,
        photoId,
        hasLocation: false,
        lat: 0,
        lng: 0,
        accuracyMeters: 0,
        addressLabel: '',
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setReplyText('');
      setPendingPhoto('');
      onNotify('Respuesta enviada en privado.', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `privateChats/${activeThread.id}`);
      } catch {
        onNotify(
          'No pudimos enviar tu respuesta. Revisá tu conexión e intentá de nuevo.',
          'warning'
        );
      }
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDeleteThread = async () => {
    if (!confirmDeleteThread) return;
    if (!emailVerified) {
      onNotify('Confirmá primero tu correo electrónico para eliminar chats.', 'warning');
      setConfirmDeleteThread(null);
      return;
    }

    const target = confirmDeleteThread;
    setDeletingId(target.id);
    try {
      // Best-effort cleanup of messages and attached chatPhotos
      try {
        const msgSnap = await getDocs(
          query(collection(db, 'privateChats', target.id, 'messages'), limit(200))
        );
        const batch = writeBatch(db);
        msgSnap.docs.forEach((d) => {
          const data = d.data() as { hasPhoto?: boolean; photoId?: string };
          if (data.hasPhoto && data.photoId) {
            batch.delete(doc(db, 'chatPhotos', data.photoId));
          }
          batch.delete(d.ref);
        });
        if (!msgSnap.empty) {
          await batch.commit();
        }
      } catch {
        // Proceed with deleting the parent thread doc
      }

      await deleteDoc(doc(db, 'privateChats', target.id));
      setConfirmDeleteThread(null);
      if (selectedThreadId === target.id) {
        setSelectedThreadId(null);
        setMobileShowDetail(false);
      }
      onNotify('Conversación privada eliminada.', 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `privateChats/${target.id}`);
      } catch {
        onNotify('No pudimos eliminar la conversación en este momento.', 'warning');
      }
    } finally {
      setDeletingId(null);
    }
  };

  if (threads.length === 0) {
    return (
      <div className="rounded-[2rem] bg-white border border-[#E8D9C8] p-10 md:p-14 text-center">
        <div className="w-16 h-16 mx-auto rounded-3xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center mb-5">
          <MessageSquareText className="w-8 h-8" />
        </div>
        <h2 className="font-display text-2xl font-semibold text-[#0E6E68] mb-2">
          Todavía no hay chats privados
        </h2>
        <p className="text-sm text-[#63564E] max-w-md mx-auto leading-relaxed">
          Cuando alguien encuentre a tu mascota desde «Te Encontré», escanee su QR o acerque el
          collar NFC, podrá enviarte mensajes, fotos sacadas con la cámara y su ubicación exacta
          aquí mismo en privado.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Threads List */}
      <aside
        className={`lg:col-span-4 bg-white border border-[#E8D9C8] rounded-[2rem] p-4 flex flex-col max-h-[600px] ${
          mobileShowDetail ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="px-2 pb-3 mb-2 border-b border-[#F8EFE4] flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0E6E68]">
              Conversaciones
            </h2>
            <p className="text-[11px] text-[#63564E] flex items-center gap-1">
              <Lock className="w-3 h-3 shrink-0" />
              <span>Mensajes privados con fotos y GPS</span>
            </p>
          </div>
          <span className="text-xs font-semibold text-[#14857C] tabular-nums">
            {threads.length}
          </span>
        </div>

        <ul className="space-y-2 overflow-y-auto pr-1 flex-1">
          {threads.map((t) => {
            const isSelected = t.id === selectedThreadId;
            const hasUnread = (t.unreadForOwner ?? 0) > 0;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => handleSelectThread(t)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#0E6E68] bg-[#E0F4F1]/50'
                      : hasUnread
                      ? 'border-[#F4B8AE] bg-[#FFF0EC]/60 hover:bg-[#FFF0EC]'
                      : 'border-[#F8EFE4] bg-[#FFFBF6] hover:bg-[#F8EFE4]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0E6E68] truncate">
                        {t.petName}
                      </p>
                      <p className="text-[11px] text-[#63564E] truncate">
                        {t.finderName || 'Persona solidaria'}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[10px] text-[#63564E] whitespace-nowrap">
                        {formatRelativeDate(t.updatedAt)}
                      </span>
                      {hasUnread && (
                        <span className="px-2 py-0.5 rounded-full bg-[#D44A3A] text-white text-[10px] font-semibold tabular-nums">
                          {t.unreadForOwner}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[#26201D] line-clamp-2 leading-snug mb-2">
                    {t.lastSenderRole === 'owner' ? 'Vos: ' : ''}
                    {t.lastMessagePreview || 'Nuevo mensaje privado'}
                  </p>
                  <div className="flex items-center gap-2.5 text-[10px] font-medium text-[#14857C]">
                    {t.hasPhoto && (
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="w-3 h-3" />
                        <span>Foto</span>
                      </span>
                    )}
                    {t.hasLocation && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#D44A3A]" />
                        <span>Ubicación GPS</span>
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Active Conversation */}
      <section
        className={`lg:col-span-8 bg-[#FFFBF6] border border-[#E8D9C8] rounded-[2rem] overflow-hidden flex flex-col min-h-[480px] max-h-[600px] ${
          mobileShowDetail ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {!activeThread ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <MessageSquareText className="w-8 h-8 text-[#14857C]/60 mb-3" />
            <p className="text-sm font-medium text-[#0E6E68]">
              Elegí una conversación para leer los mensajes y ver las fotos enviadas.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="px-5 py-4 bg-[#0E6E68] text-[#FFFBF6] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  aria-label="Volver a conversaciones"
                  className="lg:hidden w-8 h-8 rounded-xl bg-[#FFFBF6]/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold leading-tight truncate">
                    {activeThread.petName} · {activeThread.finderName || 'Persona solidaria'}
                  </h3>
                  <p className="text-[11px] text-[#BCE6DF] truncate">
                    Código {activeThread.petCode} · Chat privado en tiempo real
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingId === activeThread.id}
                onClick={() => setConfirmDeleteThread(activeThread)}
                title="Eliminar conversación"
                aria-label="Eliminar conversación"
                className="p-2 rounded-xl bg-[#FFFBF6]/10 hover:bg-[#D44A3A] text-[#FFFBF6] transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#FFFBF6]">
              {loadingMsgs && messages.length === 0 ? (
                <p className="text-center text-xs text-[#63564E] py-10">
                  Cargando conversación...
                </p>
              ) : messages.length === 0 ? (
                <p className="text-center text-xs text-[#63564E] py-10">
                  Todavía no hay mensajes en este chat.
                </p>
              ) : (
                messages.map((m) => {
                  const isOwner = m.senderRole === 'owner';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isOwner ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 space-y-2 shadow-xs ${
                          isOwner
                            ? 'bg-[#0E6E68] text-[#FFFBF6] rounded-br-sm'
                            : 'bg-white text-[#26201D] border border-[#E8D9C8] rounded-bl-sm'
                        }`}
                      >
                        {!isOwner && (
                          <p className="text-[10px] font-semibold text-[#D44A3A]">
                            {m.senderName || activeThread.finderName || 'Persona que la encontró'}
                          </p>
                        )}

                        {m.hasPhoto && (
                          <ChatPhotoThumb
                            photoId={m.photoId}
                            localPreviewUrl={
                              m.photoId ? localPhotoMapRef.current[m.photoId] : undefined
                            }
                            alt={`Foto enviada sobre ${activeThread.petName}`}
                          />
                        )}

                        {m.hasLocation && (
                          <div
                            className={`rounded-xl p-2.5 text-[11px] flex items-start gap-2 ${
                              isOwner
                                ? 'bg-[#FFFBF6]/14 text-[#FFFBF6]'
                                : 'bg-[#FFFBF6] border border-[#E8D9C8] text-[#26201D]'
                            }`}
                          >
                            <MapPin
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                isOwner ? 'text-[#F2C14E]' : 'text-[#D44A3A]'
                              }`}
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="font-semibold leading-snug">
                                {m.addressLabel || `${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}`}
                              </p>
                              <p className="font-mono text-[10px] opacity-85 tabular-nums">
                                {m.lat.toFixed(5)}, {m.lng.toFixed(5)} · ±
                                {Math.round(m.accuracyMeters)} m
                              </p>
                              <a
                                href={`https://maps.google.com/?q=${m.lat.toFixed(6)},${m.lng.toFixed(6)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 font-medium underline underline-offset-2 pt-0.5 ${
                                  isOwner ? 'text-[#BCE6DF]' : 'text-[#0E6E68]'
                                }`}
                              >
                                <span>Abrir en Google Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        )}

                        {m.text && (
                          <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                            {m.text}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] text-[#63564E] mt-1 px-1">
                        {isOwner ? 'Vos' : m.senderName || 'Quien la encontró'} ·{' '}
                        {formatFullDate(m.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Pending photo preview */}
            {pendingPhoto && (
              <div className="px-4 py-2 bg-[#F8EFE4]/85 border-t border-[#E8D9C8] flex items-center gap-3">
                <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-[#0E6E68]/40 shrink-0">
                  <img
                    src={pendingPhoto}
                    alt="Foto lista para enviar"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingPhoto('')}
                    aria-label="Quitar foto adjunta"
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[#26201D]/80 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#63564E]">Foto adjunta lista para enviar</p>
              </div>
            )}

            {/* Reply Composer */}
            <form
              onSubmit={handleSendReply}
              className="p-3 bg-white border-t border-[#E8D9C8] flex items-end gap-2"
            >
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                title="Adjuntar foto desde la cámara"
                aria-label="Adjuntar foto desde la cámara"
                className="w-11 h-11 rounded-2xl bg-[#FFF0EC] border border-[#F4B8AE] text-[#D44A3A] hover:bg-[#D44A3A] hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <Camera className="w-5 h-5" />
              </button>

              <textarea
                rows={1}
                maxLength={FIELD_LIMITS.chatText}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendReply(e as unknown as FormEvent);
                  }
                }}
                placeholder={`Respondé a ${activeThread.finderName || 'quien encontró a ' + activeThread.petName}...`}
                className="flex-1 min-w-0 min-h-[44px] max-h-24 py-2.5 px-3.5 rounded-2xl border border-[#DCC7B0] bg-[#FFFBF6] text-sm text-[#26201D] resize-none focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
              />

              <button
                type="submit"
                disabled={sending}
                aria-label="Enviar respuesta privada"
                className="w-11 h-11 rounded-2xl huellitas-coral-btn text-[#FFFBF6] flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </section>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => setPendingPhoto(dataUrl)}
        title="Enviar foto en el chat"
      />

      {/* In-app delete confirmation modal (never window.confirm) */}
      {confirmDeleteThread && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setConfirmDeleteThread(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 shadow-xl"
          >
            <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2">
              Eliminar conversación
            </h3>
            <p className="text-sm text-[#63564E] leading-relaxed mb-6">
              Se borrarán los mensajes y las fotos compartidas en este chat sobre{' '}
              <strong>{confirmDeleteThread.petName}</strong>. Esta acción no se puede deshacer.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteThread(null)}
                className="px-4 py-2 rounded-xl border border-[#E8D9C8] bg-white text-sm text-[#63564E] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingId === confirmDeleteThread.id}
                onClick={() => void handleConfirmDeleteThread()}
                className="px-4 py-2 rounded-xl bg-[#B33628] text-white text-sm font-medium hover:bg-[#7C2D12] disabled:opacity-60 cursor-pointer"
              >
                {deletingId === confirmDeleteThread.id ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
