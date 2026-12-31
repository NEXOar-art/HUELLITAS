import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Camera,
  Check,
  ExternalLink,
  Lock,
  MapPin,
  MessageSquareText,
  Send,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ResolvedAddress } from '../lib/geocoding';
import { cacheChatPhoto } from '../lib/storage';
import {
  clampString,
  formatFullDate,
  generateSecureRoomId,
} from '../lib/utils';
import {
  FIELD_LIMITS,
  Pet,
  PrivateChatMessage,
  PrivateChatThread,
} from '../types';
import { CameraCaptureModal } from './CameraCaptureModal';
import { ChatPhotoThumb } from './ChatPhotoThumb';

interface PrivateFinderChatProps {
  pet: Pet;
  isDemo: boolean;
  lastCoords: {
    lat: number;
    lng: number;
    accuracy: number;
  } | null;
  lastAddress: ResolvedAddress | null;
  requestingGps: boolean;
  onRequestGps: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

const STORAGE_PREFIX = 'huellitas_chat_thread_';

function loadStoredThreadId(petCode: string): string {
  if (typeof window === 'undefined') return '';
  try {
    const val = window.localStorage.getItem(`${STORAGE_PREFIX}${petCode}`) || '';
    return val.length >= 20 ? val : '';
  } catch {
    return '';
  }
}

function saveStoredThreadId(petCode: string, threadId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${petCode}`, threadId);
  } catch {
    // Ignore storage quota errors
  }
}

function removeStoredThreadId(petCode: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${petCode}`);
  } catch {
    // Ignore storage errors
  }
}

interface LocalDemoMsg extends PrivateChatMessage {
  localPhotoUrl?: string;
}

export function PrivateFinderChat({
  pet,
  isDemo,
  lastCoords,
  lastAddress,
  requestingGps,
  onRequestGps,
  onNotify,
}: PrivateFinderChatProps) {
  const [threadId, setThreadId] = useState<string>(() =>
    isDemo ? '' : loadStoredThreadId(pet.petCode)
  );
  const [threadExists, setThreadExists] = useState(false);
  const [threadMeta, setThreadMeta] = useState<PrivateChatThread | null>(null);
  const [messages, setMessages] = useState<LocalDemoMsg[]>([]);
  const [finderName, setFinderName] = useState('');
  const [text, setText] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<string>('');
  const [attachLocation, setAttachLocation] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const localPhotoMapRef = useRef<Record<string, string>>({});

  // Reset cleanly when switching pet cards
  useEffect(() => {
    setPendingPhoto('');
    setText('');
    setMessages([]);
    setThreadMeta(null);
    setThreadExists(false);
    if (isDemo) {
      setThreadId('');
    } else {
      setThreadId(loadStoredThreadId(pet.petCode));
    }
  }, [pet.petCode, isDemo]);

  // Verify existing stored thread (if any) belongs to this pet and subscribe in real time
  useEffect(() => {
    if (isDemo || !threadId) return;
    let cancelled = false;
    let unsubThread: (() => void) | null = null;
    let unsubMsgs: (() => void) | null = null;

    async function connectExisting() {
      try {
        const snap = await getDoc(doc(db, 'privateChats', threadId));
        if (cancelled) return;
        if (!snap.exists()) {
          removeStoredThreadId(pet.petCode);
          setThreadId('');
          setThreadExists(false);
          setThreadMeta(null);
          return;
        }
        const meta = snap.data() as PrivateChatThread;
        if (meta.petCode !== pet.petCode) {
          removeStoredThreadId(pet.petCode);
          setThreadId('');
          setThreadExists(false);
          setThreadMeta(null);
          return;
        }
        setThreadExists(true);
        setThreadMeta(meta);
        if (meta.finderName) {
          setFinderName((prev) => prev || meta.finderName);
        }

        unsubThread = onSnapshot(
          doc(db, 'privateChats', threadId),
          (tSnap) => {
            if (!tSnap.exists()) return;
            const latest = tSnap.data() as PrivateChatThread;
            setThreadMeta(latest);
            if (latest.unreadForFinder > 0) {
              void updateDoc(doc(db, 'privateChats', threadId), {
                unreadForFinder: 0,
              }).catch(() => {
                // Ignore read-receipt race
              });
            }
          },
          () => {
            // Non-fatal listener drop
          }
        );

        const q = query(
          collection(db, 'privateChats', threadId, 'messages'),
          orderBy('createdAt', 'asc'),
          limit(60)
        );
        unsubMsgs = onSnapshot(
          q,
          (mSnap) => {
            const list: LocalDemoMsg[] = mSnap.docs.map((d) => {
              const data = d.data() as Omit<PrivateChatMessage, 'id'>;
              return {
                id: d.id,
                ...data,
                localPhotoUrl: data.photoId ? localPhotoMapRef.current[data.photoId] : undefined,
              };
            });
            setMessages(list);
          },
          (err) => {
            try {
              handleFirestoreError(err, OperationType.LIST, `privateChats/${threadId}/messages`);
            } catch {
              // Silent graceful recovery
            }
          }
        );
      } catch {
        // Thread lookup unavailable
      }
    }

    void connectExisting();
    return () => {
      cancelled = true;
      unsubThread?.();
      unsubMsgs?.();
    };
  }, [threadId, pet.petCode, isDemo]);

  // Auto-scroll smoothly when a new message arrives
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const cleanText = clampString(text, FIELD_LIMITS.chatText);
    const hasPhoto = Boolean(pendingPhoto);
    const hasLocation = attachLocation && Boolean(lastCoords);

    if (!cleanText && !hasPhoto && !hasLocation) {
      onNotify('Escribí un mensaje, sacá una foto o adjuntá tu ubicación GPS.', 'info');
      return;
    }

    if (!pet.alertsEnabled && !isDemo) {
      onNotify('Los avisos de esta mascota están pausados por su familia.', 'info');
      return;
    }

    setSending(true);
    const addressLabel = hasLocation
      ? clampString(
          lastAddress?.fullAddress ||
            (lastCoords ? `${lastCoords.lat.toFixed(5)}, ${lastCoords.lng.toFixed(5)}` : ''),
          FIELD_LIMITS.addressLabel
        )
      : '';
    const cleanFinderName = clampString(finderName, FIELD_LIMITS.finderName);
    const previewBase =
      cleanText ||
      (hasPhoto && hasLocation
        ? 'Foto y ubicación enviadas'
        : hasPhoto
        ? 'Foto enviada desde la cámara'
        : 'Ubicación GPS enviada');
    const preview = clampString(previewBase, FIELD_LIMITS.chatPreview);

    if (isDemo) {
      const demoId = generateSecureRoomId('dm');
      const photoId = hasPhoto ? generateSecureRoomId('ph') : '';
      const newMsg: LocalDemoMsg = {
        id: demoId,
        threadId: 'demo-thread',
        petCode: pet.petCode,
        ownerId: pet.ownerId,
        senderRole: 'finder',
        senderName: cleanFinderName || 'Vos',
        text: cleanText,
        hasPhoto,
        photoId,
        hasLocation,
        lat: hasLocation && lastCoords ? lastCoords.lat : 0,
        lng: hasLocation && lastCoords ? lastCoords.lng : 0,
        accuracyMeters: hasLocation && lastCoords ? Math.max(0, Math.round(lastCoords.accuracy)) : 0,
        addressLabel,
        createdAt: Timestamp.now(),
        localPhotoUrl: hasPhoto ? pendingPhoto : undefined,
      };
      setMessages((prev) => [...prev, newMsg]);
      setText('');
      setPendingPhoto('');
      setSending(false);
      onNotify('Mensaje enviado en vista previa interactiva.', 'success');
      return;
    }

    const activeThreadId = threadId && threadId.length >= 20 ? threadId : generateSecureRoomId('ch');
    const messageId = generateSecureRoomId('msg');
    const photoId = hasPhoto ? generateSecureRoomId('ph') : '';

    try {
      const batch = writeBatch(db);
      const threadRef = doc(db, 'privateChats', activeThreadId);
      const msgRef = doc(db, 'privateChats', activeThreadId, 'messages', messageId);

      const nextUnreadOwner = Math.min(10000, (threadMeta?.unreadForOwner ?? 0) + 1);

      if (!threadExists) {
        batch.set(threadRef, {
          threadId: activeThreadId,
          petCode: pet.petCode,
          petName: clampString(pet.name, FIELD_LIMITS.petName),
          ownerId: pet.ownerId,
          finderName: cleanFinderName,
          lastMessagePreview: preview,
          lastSenderRole: 'finder',
          hasLocation,
          hasPhoto,
          unreadForOwner: 1,
          unreadForFinder: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(threadRef, {
          finderName: cleanFinderName || threadMeta?.finderName || '',
          lastMessagePreview: preview,
          lastSenderRole: 'finder',
          hasLocation: Boolean(threadMeta?.hasLocation || hasLocation),
          hasPhoto: Boolean(threadMeta?.hasPhoto || hasPhoto),
          unreadForOwner: nextUnreadOwner,
          unreadForFinder: 0,
          updatedAt: serverTimestamp(),
        });
      }

      if (hasPhoto && photoId) {
        cacheChatPhoto(photoId, pendingPhoto);
        localPhotoMapRef.current[photoId] = pendingPhoto;
        batch.set(doc(db, 'chatPhotos', photoId), {
          photoId,
          threadId: activeThreadId,
          petCode: pet.petCode,
          ownerId: pet.ownerId,
          dataUrl: pendingPhoto,
          createdAt: serverTimestamp(),
        });
      }

      batch.set(msgRef, {
        threadId: activeThreadId,
        petCode: pet.petCode,
        ownerId: pet.ownerId,
        senderRole: 'finder',
        senderName: cleanFinderName,
        text: cleanText,
        hasPhoto,
        photoId,
        hasLocation,
        lat: hasLocation && lastCoords ? Number(lastCoords.lat.toFixed(6)) : 0,
        lng: hasLocation && lastCoords ? Number(lastCoords.lng.toFixed(6)) : 0,
        accuracyMeters: hasLocation && lastCoords ? Math.max(0, Math.min(100000, Math.round(lastCoords.accuracy))) : 0,
        addressLabel,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      const nextMeta: PrivateChatThread = {
        id: activeThreadId,
        threadId: activeThreadId,
        petCode: pet.petCode,
        petName: clampString(pet.name, FIELD_LIMITS.petName),
        ownerId: pet.ownerId,
        finderName: cleanFinderName || threadMeta?.finderName || '',
        lastMessagePreview: preview,
        lastSenderRole: 'finder',
        hasLocation: Boolean(threadMeta?.hasLocation || hasLocation),
        hasPhoto: Boolean(threadMeta?.hasPhoto || hasPhoto),
        unreadForOwner: threadExists ? nextUnreadOwner : 1,
        unreadForFinder: 0,
        createdAt: threadMeta?.createdAt ?? Timestamp.now(),
        updatedAt: Timestamp.now(),
      };
      setThreadMeta(nextMeta);

      if (!threadExists) {
        saveStoredThreadId(pet.petCode, activeThreadId);
        setThreadExists(true);
        setThreadId(activeThreadId);
      }

      setText('');
      setPendingPhoto('');
      onNotify(
        hasPhoto
          ? `¡Foto${hasLocation ? ' y ubicación' : ''} enviadas por el chat privado al dueño!`
          : 'Mensaje enviado en privado al dueño.',
        'success'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `privateChats/${activeThreadId}`);
      } catch {
        onNotify('No pudimos enviar el mensaje. Revisá tu conexión y volvé a intentar.', 'warning');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-[#FFFBF6] border border-[#E8D9C8] rounded-[2rem] overflow-hidden flex flex-col h-full">
      {/* Header */}
      <div className="px-5 py-4 bg-[#0E6E68] text-[#FFFBF6] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FFFBF6]/15 flex items-center justify-center shrink-0">
            <MessageSquareText className="w-4 h-4 text-[#F2C14E]" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold leading-tight truncate">
              Chat privado con el dueño
            </h3>
            <p className="text-[11px] text-[#BCE6DF] flex items-center gap-1">
              <Lock className="w-3 h-3 shrink-0" />
              <span className="truncate">Solo lo ve la familia de {pet.name}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Optional compact sender name */}
      <div className="px-4 py-2.5 bg-[#F8EFE4]/75 border-b border-[#E8D9C8] flex items-center gap-2">
        <label htmlFor="finder-chat-name" className="text-[11px] font-medium text-[#63564E] whitespace-nowrap">
          Tu nombre:
        </label>
        <input
          id="finder-chat-name"
          type="text"
          maxLength={FIELD_LIMITS.finderName}
          value={finderName}
          onChange={(e) => setFinderName(e.target.value)}
          placeholder="Opcional (ej.: Lucía)"
          className="flex-1 min-w-0 h-8 px-3 rounded-xl border border-[#DCC7B0] bg-white text-xs text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
        />
      </div>

      {/* Messages Feed */}
      <div className="flex-1 min-h-[240px] max-h-[340px] overflow-y-auto px-4 py-4 space-y-3 bg-[#FFFBF6]">
        {messages.length === 0 ? (
          <div className="h-full min-h-[190px] flex flex-col items-center justify-center text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF0EC] text-[#D44A3A] flex items-center justify-center mb-3">
              <Camera className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#0E6E68] mb-1">
              Enviá una foto y la ubicación de {pet.name}
            </p>
            <p className="text-xs text-[#63564E] leading-relaxed max-w-xs">
              Usá el ícono de cámara para sacar una foto desde la app, escribí cómo está y
              compartí su ubicación exacta en privado con su dueño.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isFinder = m.senderRole === 'finder';
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isFinder ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 space-y-2 shadow-xs ${
                    isFinder
                      ? 'bg-[#0E6E68] text-[#FFFBF6] rounded-br-sm'
                      : 'bg-[#F8EFE4] text-[#26201D] border border-[#E8D9C8] rounded-bl-sm'
                  }`}
                >
                  {!isFinder && (
                    <p className="text-[10px] font-semibold text-[#D44A3A]">
                      Familia de {pet.name}
                    </p>
                  )}

                  {m.hasPhoto && (
                    <ChatPhotoThumb
                      photoId={m.photoId}
                      localPreviewUrl={m.localPhotoUrl}
                      alt={`Foto enviada sobre ${pet.name}`}
                    />
                  )}

                  {m.hasLocation && (
                    <div
                      className={`rounded-xl p-2.5 text-[11px] flex items-start gap-2 ${
                        isFinder
                          ? 'bg-[#FFFBF6]/14 text-[#FFFBF6]'
                          : 'bg-white border border-[#E8D9C8] text-[#26201D]'
                      }`}
                    >
                      <MapPin
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          isFinder ? 'text-[#F2C14E]' : 'text-[#D44A3A]'
                        }`}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-semibold leading-snug">
                          {m.addressLabel || `${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}`}
                        </p>
                        <p className="font-mono text-[10px] opacity-85 tabular-nums">
                          {m.lat.toFixed(5)}, {m.lng.toFixed(5)} · ±{Math.round(m.accuracyMeters)} m
                        </p>
                        <a
                          href={`https://maps.google.com/?q=${m.lat.toFixed(6)},${m.lng.toFixed(6)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 font-medium underline underline-offset-2 pt-0.5 ${
                            isFinder ? 'text-[#BCE6DF]' : 'text-[#0E6E68]'
                          }`}
                        >
                          <span>Ver ubicación</span>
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
                  {isFinder ? m.senderName || 'Vos' : 'Dueño'} · {formatFullDate(m.createdAt)}
                </span>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Pending attachments bar (photo preview + location toggle status) */}
      {(pendingPhoto || lastCoords) && (
        <div className="px-4 py-2 bg-[#F8EFE4]/85 border-t border-[#E8D9C8] flex flex-wrap items-center gap-2">
          {pendingPhoto && (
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
          )}

          {lastCoords && (
            <button
              type="button"
              onClick={() => setAttachLocation((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                attachLocation
                  ? 'bg-[#E0F4F1] border-[#9FD5CC] text-[#0E6E68]'
                  : 'bg-white border-[#DCC7B0] text-[#63564E]'
              }`}
            >
              {attachLocation ? (
                <Check className="w-3 h-3 text-[#0E6E68]" />
              ) : (
                <MapPin className="w-3 h-3" />
              )}
              <span className="truncate max-w-[190px]">
                {attachLocation
                  ? `Ubicación ±${lastCoords.accuracy} m adjunta`
                  : 'Adjuntar ubicación GPS'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="p-3 bg-white border-t border-[#E8D9C8] flex items-end gap-2"
      >
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          disabled={!pet.alertsEnabled && !isDemo}
          title="Sacar foto de la mascota desde la app"
          aria-label="Sacar foto de la mascota"
          className="w-11 h-11 rounded-2xl bg-[#FFF0EC] border border-[#F4B8AE] text-[#D44A3A] hover:bg-[#D44A3A] hover:text-white flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Camera className="w-5 h-5" />
        </button>

        {!lastCoords && (
          <button
            type="button"
            disabled={requestingGps || (!pet.alertsEnabled && !isDemo)}
            onClick={onRequestGps}
            title="Activar ubicación GPS"
            aria-label="Activar ubicación GPS"
            className="w-11 h-11 rounded-2xl bg-[#E0F4F1] border border-[#9FD5CC] text-[#0E6E68] hover:bg-[#BCE6DF] flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <MapPin className="w-4 h-4" />
          </button>
        )}

        <textarea
          rows={1}
          maxLength={FIELD_LIMITS.chatText}
          value={text}
          disabled={!pet.alertsEnabled && !isDemo}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend(e as unknown as FormEvent);
            }
          }}
          placeholder={
            pet.alertsEnabled || isDemo
              ? `Escribí un mensaje sobre ${pet.name}...`
              : 'Avisos pausados por el propietario'
          }
          className="flex-1 min-w-0 min-h-[44px] max-h-24 py-2.5 px-3.5 rounded-2xl border border-[#DCC7B0] bg-[#FFFBF6] text-sm text-[#26201D] resize-none focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={sending || (!pet.alertsEnabled && !isDemo)}
          aria-label="Enviar mensaje privado"
          className="w-11 h-11 rounded-2xl huellitas-coral-btn text-[#FFFBF6] flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => {
          setPendingPhoto(dataUrl);
          if (lastCoords) setAttachLocation(true);
        }}
        title={`Foto de ${pet.name}`}
      />
    </div>
  );
}
